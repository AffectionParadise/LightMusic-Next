import { EventEmitter } from 'node:events'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const helper = '../helpers/folium-output.mjs'
const { watchExclusiveSink, watchTapDelivery } = await import(helper)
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
    over100: 1, max: 101.5, silent: 1, jumps: 1, errors: 1, warnings: 1 })
  expect(outputs[1]).toMatchObject({ writes: 1, max: 0, jumps: 0, silent: 0 })
})

it('采集探针分开统计音频图推进与事件交付，忽略其他处理器，重新计数后不携带旧间隔', () => {
  let time = 1000
  class Node {
    context = { currentTime: 0 }
    port = new EventTarget()
    send(token: number) {
      this.port.dispatchEvent(new MessageEvent('message', { data: { token, bytes: [1] } }))
    }
  }
  const page = { AudioWorkletNode: Node, top: {} }
  page.top = page
  runInNewContext('(' + watchTapDelivery.toString() + ')()', { window: page, Date: { now: () => time } })
  const open = (name: string) => Reflect.construct(page.AudioWorkletNode, [{}, name])
  open('light-signal').send(3)
  const tap = open('light-tap')
  tap.send(1)
  time += 141
  tap.context.currentTime = 0.032
  tap.send(1)
  const result = () => Reflect.get(page, 'foliumTap')
  expect(result()[1].gaps).toEqual([{ at: 1000, gap: 141, graph: 32 }])
  expect(result()[3]).toBeUndefined()
  expect(JSON.stringify(result())).not.toContain('bytes')
  Reflect.set(page, 'foliumTap', {})
  time += 2000
  tap.send(2)
  expect(result()[2]).toMatchObject({ count: 1, over100: 0, max: 0 })
})
