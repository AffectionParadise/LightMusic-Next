import { EventEmitter } from 'node:events'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const helper = '../helpers/folium-output.mjs'
const { watchExclusiveSink, watchTapDelivery, watchStyleReturn } = await import(helper)
const args = ['wasapi2sink', 'name=endpoint', 'exclusive=true']

function install() {
  class ChildProcess {
    stderr = new EventEmitter()
    spawn(options: { args: string[], envPairs: string[] }) { return options }
  }
  const context = { process: { getBuiltinModule: () => ({ ChildProcess }) } }
  runInNewContext('(' + watchExclusiveSink.toString() + ')()', context)
  return { ChildProcess, outputs: Reflect.get(context, 'foliumOutputs') }
}

it('只增强有端点名称的独占管道，不污染共享输出和下一次打开的环境', () => {
  const { ChildProcess, outputs } = install()
  const child = new ChildProcess()
  const envPairs = ['GST_DEBUG=0', 'GST_DEBUG_NO_COLOR=0', 'GST_REGISTRY_UPDATE=no']
  for (const flags of [[], args.slice(0, 2), ['wasapi2sink', 'exclusive=true']]) {
    const options = { args: flags, envPairs }
    expect(child.spawn(options)).toBe(options)
  }
  expect(outputs).toEqual([])
  const options = child.spawn({ args, envPairs })
  expect(options.envPairs).toEqual(['GST_REGISTRY_UPDATE=no', expect.stringContaining('wasapi2ringbuffer:6'), 'GST_DEBUG_NO_COLOR=1'])
  expect(envPairs[0]).toBe('GST_DEBUG=0')
})

it('按插件的时间统计独占请求，跨行拆包、秒进位、补静音和旧进程迟到分别归属', () => {
  const { ChildProcess, outputs } = install()
  const first = new ChildProcess(), second = new ChildProcess()
  for (const child of [first, second]) child.spawn({ args, envPairs: [] })
  const write = (time: string, offset: number) =>
    '0:00:' + time + ' LOG gst_wasapi2_rbuf_process_write_exclusive:<sink> Writing 480 frames offset at ' + offset + '\r\n'
  const send = (line: string) => first.stderr.emit('data', Buffer.from(line))
  send('Buffer size: 480 frames, period: 480 frames, seg')
  send('size: 1920 bytes, segtotal: 20\n' + write('09.990000000', 0) + write('10.090000000', 480))
  send('0:00:10.091 WARN device\n0:00:10.092 ERROR rejected\n')
  send('0:00:10.093 LOG gst_wasapi2_rbuf_process_write_exclusive: Staging buffer not filled 0 < 4096\n')
  send('0:00:10.094 LOG gst_wasapi2_rbuf_process_write: Writing 480 frames offset at 960\n')
  second.stderr.emit('data', Buffer.from(write('00.080000000', 0)))
  send(write('10.191500000', 1440))
  expect(outputs[0]).toMatchObject({ period: 480, segmentBytes: 1920, segments: 20, writes: 3, frames: 1440,
    over100: 1, max: 101.5, silent: 1, jumps: 1, errors: 1, warnings: 1,
    peak: { afterMs: 100, request: 3 }, firstSecondMax: 101.5, laterMax: 0,
    gaps: [{ afterMs: 100, request: 3, gap: 101.5 }] })
  expect(outputs[1]).toMatchObject({ writes: 1, max: 0, jumps: 0, silent: 0 })
})

it('独占周期的首秒与后续峰值分开统计，跨界的间隔按起点归属且不从总数中扣除', () => {
  const { ChildProcess, outputs } = install()
  const child = new ChildProcess()
  child.spawn({ args, envPairs: [] })
  const times = ['03.200', '03.700', '04.200', '04.310', '04.430']
  for (const [i, time] of times.entries())
    child.stderr.emit('data', Buffer.from('0:00:' + time +
      ' LOG gst_wasapi2_rbuf_process_write_exclusive: Writing 480 frames offset at ' + i * 480 + '\n'))
  expect(outputs[0]).toMatchObject({ writes: 5, max: 500, over100: 4, firstSecondMax: 500, laterMax: 120,
    peak: { afterMs: 0, request: 2 } })
  expect(outputs[0].gaps.at(-1)).toEqual({ afterMs: 1110, request: 5, gap: 120, boundary: false, continuous: true })
})

it('区分单管线中的监视器启停和连续帧偏移下的迟到请求，保留超限总数', () => {
  const { ChildProcess, outputs } = install()
  const child = new ChildProcess()
  child.spawn({ args, envPairs: [] })
  const send = (s: string) => child.stderr.emit('data', Buffer.from(s))
  const write = (time: string, offset: number) =>
    send('0:00:' + time + ' LOG gst_wasapi2_rbuf_process_write_exclusive: Writing 480 frames offset at ' + offset + '\n')
  send('DEBUG Start monitor timer\n')
  write('00.010', 0)
  write('00.111', 480)
  send('DEBUG Stop monitor timer\nDEBUG Start mon')
  send('itor timer\n')
  for (let i = 0; i < 15; i++) write(String(i + 1) + '.000', i * 480)
  expect(outputs[0]).toMatchObject({ starts: 2, stops: 1, jumps: 1, over100: 16 })
  expect(outputs[0].gaps).toHaveLength(12)
  expect(outputs[0].gaps.slice(0, 3)).toMatchObject([
    { gap: 101, boundary: false, continuous: true },
    { gap: 889, boundary: true, continuous: false },
    { gap: 1000, boundary: false, continuous: true }
  ])
})

function tapProbe() {
  let time = 1000
  class Node {
    context = { currentTime: 0, baseLatency: 0.03 }
    port = new EventTarget()
    send(token: number) {
      this.port.dispatchEvent(new MessageEvent('message', { data: { token, bytes: [1] } }))
    }
  }
  const page = { AudioWorkletNode: Node, top: {} }
  page.top = page
  runInNewContext('(' + watchTapDelivery.toString() + ')()', {
    window: page, Date: { now: () => time }, performance: { now: () => time }
  })
  const open = (name: string) => Reflect.construct(page.AudioWorkletNode, [{}, name])
  return { page, open, advance(ms: number) { time += ms }, result: () => Reflect.get(page, 'foliumTap') }
}

it('采集探针分开统计音频图推进与事件交付，忽略其他处理器，重新计数后不携带旧间隔', () => {
  const { page, open, advance, result } = tapProbe()
  open('light-signal').send(3)
  const tap = open('light-tap')
  tap.send(1)
  const closing = { token: 1, tapBlocks: 0, tapMax: 0, tapTimes: [] }
  Reflect.set(page, 'foliumReturn', closing)
  advance(141)
  tap.context.currentTime = 0.032
  tap.send(1)
  expect(result()[1].gaps).toEqual([{ at: 1000, gap: 141, graph: 32 }])
  expect(result()[3]).toBeUndefined()
  expect(JSON.stringify(result())).not.toContain('bytes')
  Reflect.set(page, 'foliumTap', {})
  advance(2000)
  tap.send(2)
  expect(result()[2]).toMatchObject({ count: 1, over100: 0, max: 0 })
  advance(200)
  tap.send(2)
  expect(closing).toEqual({ token: 1, tapBlocks: 1, tapMax: 141, graphMs: 32, tapTimes: [1000, 1141] })
})

it('逐秒交付下界排除补发尖峰，保留短间隔累积的时钟差并按采集令牌隔离', () => {
  const { page, open, advance, result } = tapProbe()
  const tap = open('light-tap')
  const delays: number[] = []
  Reflect.set(page, 'foliumTrace', { tapDelay: ({ gap }: { gap: number }) => delays.push(gap) })
  for (let ms = 0; ms <= 4000; ms += 10) {
    if (ms) advance(10)
    if ((ms > 1100 && ms < 1210) || (ms > 2010 && ms < 2070) ||
        (ms > 1960 && ms < 2000) || (ms > 2960 && ms < 3000)) continue
    const deficit = ms === 1210 ? 100 : ms >= 3000 ? 60 : ms >= 2000 ? 30 : 0
    tap.context.currentTime = (ms - deficit) / 1000
    tap.send(8)
    if (ms >= 3000) tap.send(9)
  }
  expect(delays).toEqual([110, 60])
  expect(result()[8]).toMatchObject({ over100: 1, max: 110, baseMs: 30, drift: {
    windows: 4, steps: 2, totalMs: 60, delayed: [
      { second: 2, change: 30, spread: 0, gap: 60, graph: 60, prior: { second: 1, gap: 110, graph: 10 } },
      { second: 3, change: 30 }
    ]
  } })
  expect(result()[9].drift).toEqual({ windows: 1, steps: 0, totalMs: 0, delayed: [] })
})

it('返回目录的首批操作和全部操作分别计时，最后一批完成后不再采样', () => {
  const page = new EventTarget()
  const frames: (() => void)[] = []
  let at = 0, count = 0
  runInNewContext('(' + watchStyleReturn.toString() + ')({ token: 8, count: 35 })', {
    window: page, document: { querySelectorAll: () => ({ length: count }) },
    requestAnimationFrame: (callback: () => void) => frames.push(callback),
    performance: { now: () => at }, Date: { now: () => 1000 + at }
  })
  expect(frames).toHaveLength(0)
  page.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Shift' }))
  page.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape', isComposing: true }))
  expect(frames).toHaveLength(0)
  page.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
  page.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
  expect(frames).toHaveLength(1)
  for (const [time, cards] of [[15, 0], [40, 24], [57, 35]]) {
    at = time
    count = cards
    frames.shift()!()
  }
  expect(Reflect.get(page, 'foliumReturn')).toMatchObject({
    token: 8, firstMs: 40, firstCards: 24, completeMs: 57, frameMax: 25,
    keyAt: 1000, firstAt: 1040, completeAt: 1057
  })
  expect(frames).toHaveLength(0)
})
