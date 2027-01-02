import { EventEmitter } from 'node:events'
import { spawn } from 'node:child_process'
import { PassThrough } from 'node:stream'
import { afterEach, expect, it, vi } from 'vitest'
import { Output } from '../../src/services/media/wasapi'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))
afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

function setup(input = () => new PassThrough()) {
  vi.useFakeTimers()
  const child = () => Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: input(),
    kill: vi.fn()
  })
  const children: ReturnType<typeof child>[] = []
  vi.mocked(spawn).mockImplementation(() => {
    const proc = child()
    children.push(proc)
    return proc as unknown as ReturnType<typeof spawn>
  })
  const fallback = vi.fn()
  const report = vi.fn()
  const output = new Output('.', '.', fallback, report)
  const device = '{0.0.0.00000000}.{00000000-0000-0000-0000-000000000001}'
  const push = (rate = 96000, depth = 'S24LE') =>
    output.push(7, 48000, rate, depth, true, Buffer.alloc(4096, 1), device, 8, true)
  const reject = (proc: ReturnType<typeof child>) => {
    proc.stdin.emit('error', Error('EPIPE'))
    proc.emit('exit', 1)
    proc.stderr.write('gst_capsfilter_pre')
    proc.stderr.write('pare_buf (): EMPTY')
    proc.emit('close', 1)
  }
  return { output, children, push, reject, report, fallback, device }
}

const caps = ':endpoint.GstPad:sink: caps = audio/x-raw, format=(string)S24_32LE, rate=(int)'

it('切换输出等待上次原生进程关闭，只按最新设置打开，不接受过期令牌', () => {
  const { output, children, push, fallback, report, device } = setup()
  push()
  const first = Object.assign(children[0], { pid: 123, exitCode: null, signalCode: null })
  first.stdout.write(caps + '96000\n')
  output.stop('settings')
  push(44100)
  output.stop('settings')
  push(48000)
  output.push(6, 48000, 88200, 'auto', true, Buffer.alloc(4096), device, 0, false)
  expect(children).toHaveLength(1)
  first.stdout.write(caps + '44100\n')
  first.emit('close', 1)
  expect(children).toHaveLength(2)
  expect(vi.mocked(spawn).mock.calls[1][1]).toContain('audio/x-raw,channels=2,rate=48000,format=S24LE')
  expect(report).toHaveBeenCalledOnce()
  expect(fallback).not.toHaveBeenCalled()
  output.stop()
})

it.each(['stop', 'timeout'])('等待端点释放时 %s 不会让迟到的关闭通知再次打开设备', action => {
  const { output, children, push, fallback } = setup()
  push()
  const first = Object.assign(children[0], { pid: 123, exitCode: null, signalCode: null })
  push(44100)
  if (action === 'stop') output.stop()
  vi.advanceTimersByTime(12000)
  first.emit('close', 1)
  expect(children).toHaveLength(1)
  expect(fallback).toHaveBeenCalledTimes(action === 'stop' ? 0 : 1)
})

it('独占忙只原样重试一次，不重置总时限，不重试已在播放或已失效的设备', () => {
  const { children, push, fallback } = setup()
  const busy = (index: number) => {
    children[index].stderr.write('AUDCLNT_E_DEVICE_')
    children[index].stderr.write('IN_USE')
    children[index].emit('close', 1)
  }
  push()
  vi.advanceTimersByTime(11900)
  busy(0)
  const calls = vi.mocked(spawn).mock.calls
  expect(calls[0][2]?.env?.GST_DEBUG).toContain('wasapi2ringbuffer')
  expect(calls[0][1]).toEqual(calls[1][1])
  expect(fallback).not.toHaveBeenCalled()
  vi.advanceTimersByTime(100)
  expect(fallback).toHaveBeenCalledOnce()
  push()
  busy(2)
  busy(3)
  expect(fallback).toHaveBeenCalledTimes(2)
  push()
  children[4].stdout.write(caps + '96000\n')
  busy(4)
  push()
  children[5].stderr.write('AUDCLNT_E_DEVICE_INVALIDATED')
  children[5].emit('close', 1)
  expect(fallback).toHaveBeenCalledTimes(4)
  expect(children).toHaveLength(6)
})

it('同格式独占交接等待新会话，隔离首块和迟到采样，不重启管道', () => {
  const { output, children, push, report, fallback, device } = setup()
  push()
  const child = children[0]
  child.stdin.read()
  expect(output.holdExclusive(7, 8)).toBe(false)
  child.stdout.write(caps + '96000\n')
  expect(output.holdExclusive(5, 6)).toBe(false)
  expect(output.holdExclusive(7, 9)).toBe(false)
  child.stdin.cork()
  push()
  expect(output.holdExclusive(7, 8)).toBe(false)
  child.stdin.uncork()
  child.stdin.read()
  expect(output.holdExclusive(7, 8)).toBe(true)
  expect(output.holdExclusive(7, 8)).toBe(false)
  push()
  expect(child.stdin.read()).toBeNull()
  const next = () => output.push(8, 48000, 96000, 'S24LE', true, Buffer.alloc(4096, 2), device, 8, true)
  next()
  expect(child.stdin.read()).toEqual(Buffer.alloc(4096))
  expect(report).toHaveBeenCalledTimes(2)
  expect(report).toHaveBeenLastCalledWith('WASAPI · 96000 Hz · S24_32LE')
  push()
  next()
  expect(child.stdin.read()).toEqual(Buffer.alloc(4096, 2))
  vi.advanceTimersByTime(12000)
  expect(children).toHaveLength(1)
  expect(child.kill).not.toHaveBeenCalled()
  expect(fallback).not.toHaveBeenCalled()
  output.stop()
})

it.each([1, 3])('交接时等待已提交的 %i 个采样块排空，再静音确认新令牌', blocks => {
  const { output, children, push, device, report, fallback } = setup()
  push()
  const proc = children[0]
  proc.stdin.read()
  proc.stdout.write(caps + '96000\n')
  let queued = blocks * 4096
  Object.defineProperty(proc.stdin, 'writableLength', { get: () => queued })
  expect(output.holdExclusive(7, 8)).toBe(true)
  const next = () => output.push(8, 48000, 96000, 'S24LE', true, Buffer.alloc(4096, 2), device, 8, true)
  push()
  next()
  expect(report).toHaveBeenCalledTimes(1)
  expect(proc.stdin.read()).toBeNull()
  vi.advanceTimersByTime(32)
  queued = 0
  next()
  expect(report).toHaveBeenCalledTimes(2)
  expect(proc.stdin.read()).toEqual(Buffer.alloc(4096))
  expect(output.handoff).toEqual({ status: 'ready', queued: blocks * 4096 })
  push()
  next()
  expect(proc.stdin.read()).toEqual(Buffer.alloc(4096, 2))
  vi.advanceTimersByTime(250)
  expect(children).toHaveLength(1)
  expect(fallback).not.toHaveBeenCalled()
  output.stop()
})

// 用真实可写流阻塞首块，让 Node 同时持有多个异步写入，复现主线程恢复后一批 PCM 同时到达。
function burst(count: number, { lowLatency = false, exclusive = true } = {}) {
  const writes: number[] = []
  const finish: (() => void)[] = []
  const stub = setup(() => new PassThrough({
    transform(bytes, _encoding, done) {
      writes.push(bytes[0])
      if (bytes[0]) finish.push(() => done())
      else done()
    }
  }))
  const { output, device, children } = stub
  const send = (value: number, session = 7) =>
    output.push(session, 48000, 96000, 'S24LE', exclusive, Buffer.alloc(4096, value), device, 8, lowLatency)
  send(1)
  const proc = children[0]
  proc.stdout.write(caps + '96000\n')
  for (let i = 1; i <= count; i++) send(i)
  return {
    ...stub, send, proc, writes,
    drain() {
      while (finish.length) finish.shift()!()
    }
  }
}

it('低延迟独占与共享输出沿用直接写入，不改变原本的排队策略', () => {
  for (const route of [{ exclusive: false }, { lowLatency: true }]) {
    const { output, proc, writes, drain } = burst(6, route)
    expect(proc.stdin.writableLength).toBe(6 * 4096)
    drain()
    expect(writes).toEqual([0, 1, 2, 3, 4, 5, 6])
    output.stop()
  }
})

it('独占输出同时到达六块时，切歌前只提交三块，旧写入回调不能跨会话追加数据', () => {
  const { output, send, drain, writes, proc, report, children } = burst(6)
  expect(output.holdExclusive(7, 8)).toBe(true)
  expect(proc.stdin.writableLength).toBe(3 * 4096)
  send(7, 7)
  send(8, 8)
  expect(report).toHaveBeenCalledTimes(1)
  drain()
  expect(writes).toEqual([0, 1, 2, 3])
  send(8, 8)
  send(9, 8)
  drain()
  expect(writes).toEqual([0, 1, 2, 3, 0, 9])
  expect(output.handoff).toEqual({ status: 'ready', queued: 12288, cancelledBytes: 12288 })
  expect(children).toHaveLength(1)
  output.stop()
})

it('连续播放时暂存的独占采样按原次序全部送达，超过一批待提交量仍拒绝交接', () => {
  const { output, drain, writes, proc } = burst(10)
  expect(output.holdExclusive(7, 8)).toBe(false)
  expect(output.handoff?.status).toBe('busy')
  drain()
  expect(writes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  expect(proc.stdin.writableLength).toBe(0)
  output.stop()
})

it('独占输出停止或达到原背压上限时丢弃待写旧块，迟到回调不能再提交', () => {
  for (const count of [6, 48]) {
    const { output, proc, drain, writes, fallback } = burst(count)
    if (count === 6) output.stop()
    expect(proc.kill).toHaveBeenCalledOnce()
    expect(fallback).toHaveBeenCalledTimes(count === 6 ? 0 : 1)
    drain()
    expect(writes).not.toContain(4)
  }
})

it('大量积压拒绝交接，少量写入不排空也不能靠新令牌续期', () => {
  const { output, children, push, device, report } = setup()
  push()
  const proc = children[0]
  proc.stdout.write(caps + '96000\n')
  let queued = 16384
  Object.defineProperty(proc.stdin, 'writableLength', { get: () => queued })
  expect(output.holdExclusive(7, 8)).toBe(false)
  expect(output.handoff?.status).toBe('busy')
  queued = 4096
  expect(output.holdExclusive(7, 8)).toBe(true)
  vi.advanceTimersByTime(249)
  output.push(8, 48000, 96000, 'S24LE', true, Buffer.alloc(4096, 2), device, 8, true)
  vi.advanceTimersByTime(1)
  expect(proc.kill).toHaveBeenCalledOnce()
  expect(output.handoff?.status).toBe('timeout')
  expect(report).toHaveBeenCalledOnce()
})

it.each(['rate', 'device', 'mode', 'depth', 'input', 'quality', 'latency', 'session'])(
  '交接时 %s 改变必须重新协商，旧管道不能发送就绪或失败', field => {
    const { output, children, push, report, fallback, device, reject } = setup()
    push()
    children[0].stdout.write(caps + '96000\n')
    expect(output.holdExclusive(7, 8)).toBe(true)
    output.push(field === 'session' ? 9 : 8, field === 'input' ? 44100 : 48000,
      field === 'rate' ? 0 : 96000, field === 'depth' ? 'auto' : 'S24LE', field !== 'mode',
      Buffer.alloc(4096, 2), field === 'device' ? '' : device, field === 'quality' ? 4 : 8, field !== 'latency')
    expect(children[0].kill).toHaveBeenCalledOnce()
    expect(children).toHaveLength(2)
    reject(children[0])
    children[0].stdout.write(caps + '48000\n')
    vi.advanceTimersByTime(300)
    expect(report).toHaveBeenCalledOnce()
    expect(fallback).not.toHaveBeenCalled()
    expect(children[1].kill).not.toHaveBeenCalled()
    output.stop()
  }
)

it.each(['timeout', 'failure', 'default'])('交接中途 %s 时释放端点，下一次有效推送可重建', event => {
  const { output, children, push, report, fallback, device, reject } = setup()
  push()
  children[0].stdout.write(caps + '96000\n')
  expect(output.holdExclusive(7, 8)).toBe(true)
  if (event === 'timeout') vi.advanceTimersByTime(250)
  if (event === 'failure') reject(children[0])
  if (event === 'default') output.stop('default')
  expect(children[0].kill).toHaveBeenCalledOnce()
  expect(fallback).not.toHaveBeenCalled()
  output.push(8, 48000, 96000, 'S24LE', true, Buffer.alloc(4096), device, 8, true)
  children[1].stdout.write(caps + '96000\n')
  vi.advanceTimersByTime(12000)
  expect(report).toHaveBeenCalledTimes(2)
  expect(children[1].kill).not.toHaveBeenCalled()
  expect(fallback).not.toHaveBeenCalled()
  output.stop()
})

it('reuses only the pending session output on pre-playback source fallback', () => {
  const { output, device, children } = setup()
  const push = (session: number, input = 48000) =>
    output.push(session, input, 0, 'S16LE', true, Buffer.alloc(4096), device, 4, false)
  push(1)
  output.continueOpening(1, 2)
  push(2)
  expect(children).toHaveLength(1)
  expect(output.reopens).toEqual([])
  output.continueOpening(1, 3)
  push(3)
  expect(children).toHaveLength(2)
  output.continueOpening(3, 4)
  push(4, 44100)
  expect(children).toHaveLength(3)
  expect(output.reopens.at(-1)?.reason).toBe('format')
  output.stop()
})

it('keeps only bounded same-session reopen reasons without exposing device IDs', () => {
  const { output, push, device, children, reject } = setup()
  push()
  reject(children[0])
  expect(output.reopens).toEqual([])
  output.stop('default')
  output.stop()
  push()
  push()
  expect(output.reopens).toEqual([{ at: Date.now(), reason: 'default' }])
  for (let i = 0; i < 5; i++) {
    output.stop('restored')
    push()
  }
  expect(output.reopens).toHaveLength(5)
  expect(output.reopens.every(event => event.reason === 'restored')).toBe(true)
  output.push(8, 48000, 0, 'S16LE', true, Buffer.alloc(4096), device, 8, false)
  expect(output.reopens.at(-1)?.reason).toBe('restored')
  expect(JSON.stringify(output.reopens)).not.toContain(device)
  vi.advanceTimersByTime(12000)
  output.push(8, 48000, 0, 'S16LE', true, Buffer.alloc(4096), device, 8, false)
  expect(output.reopens.at(-1)?.reason).toBe('timeout')
  output.stop()
})

it('reopens the shared pipeline for each changed output preference in the same session', () => {
  const { output, device } = setup()
  for (const [depth, quality, fast] of [
    ['S16LE', 0, false],
    ['S24LE', 0, false],
    ['S24LE', 9, false],
    ['S24LE', 9, true]
  ] as const) {
    output.push(7, 44100, 48000, depth, false, Buffer.alloc(4096), device, quality, fast)
    const args = vi.mocked(spawn).mock.calls.at(-1)![1]
    expect(args).toContain('audio/x-raw,channels=2,rate=48000,format=' + depth)
    expect(args).toContain('quality=' + quality)
    expect(args).toContain('low-latency=' + fast)
    expect(args).toEqual(fast ? expect.not.arrayContaining(['buffer-time=35000']) : expect.arrayContaining(['buffer-time=35000']))
  }
  expect(spawn).toHaveBeenCalledTimes(4)
  output.stop()
})

it('limits discovery to the native PCM pipeline without changing decoder discovery', () => {
  const { output, push, children, reject } = setup()
  const previous = process.env.GST_PLUGIN_LOADING_WHITELIST
  push()
  reject(children[0])
  for (const [, , options] of vi.mocked(spawn).mock.calls) {
    expect(options?.env?.GST_PLUGIN_LOADING_WHITELIST?.split(',')).toEqual([
      'coreelements', 'audioconvert', 'audioresample', 'wasapi2'
    ])
    expect(options?.env?.GST_REGISTRY).toMatch(/output-registry\.bin$/)
  }
  expect(process.env.GST_PLUGIN_LOADING_WHITELIST).toBe(previous)
  output.stop()
})

it('negotiates 24-bit packing on the same endpoint, waits for complete caps and keeps the stream open', () => {
  const { output, children, push, reject, report, fallback, device } = setup()
  push()
  expect(children[0].stdin.read()).toEqual(Buffer.alloc(4096))
  reject(children[0])
  const args = vi.mocked(spawn).mock.calls[1][1]
  expect(args).toEqual(expect.arrayContaining([
    'audio/x-raw,channels=2,rate=96000,format=S24_32LE',
    'device=' + device, 'exclusive=true', 'low-latency=true', 'quality=8'
  ]))
  children[1].stdout.write(caps + '96')
  expect(report).not.toHaveBeenCalled()
  children[1].stdout.write('000\r\n')
  expect(report).toHaveBeenCalledWith('WASAPI · 96000 Hz · S24_32LE')
  push()
  expect(children[1].stdin.read()).toEqual(Buffer.alloc(4096, 1))
  vi.advanceTimersByTime(13000)
  expect(fallback).not.toHaveBeenCalled()
  expect(output.openings).toBe(1)
  expect(children).toHaveLength(2)
  output.stop()
})

it('优先位深先保留两种 24 位布局，改变优先级不中断现有协商，不增加重试', () => {
  const { output, children, push, reject, fallback, device } = setup()
  output.push(7, 48000, 96000, 'S24LE', true, Buffer.alloc(4096), device, 8, true, 'depth')
  push()
  expect(children).toHaveLength(1)
  for (let i = 0; i < 6; i++) reject(children[i])
  expect(vi.mocked(spawn).mock.calls.map(([, args]) =>
    (args as string[]).find((v) => v.startsWith('audio/x-raw,channels=2'))
  )).toEqual([
    'audio/x-raw,channels=2,rate=96000,format=S24LE',
    'audio/x-raw,channels=2,rate=96000,format=S24_32LE',
    'audio/x-raw,channels=2,format=S24LE',
    'audio/x-raw,channels=2,format=S24_32LE',
    'audio/x-raw,channels=2,rate=96000',
    'audio/x-raw,channels=2'
  ])
  expect(fallback).toHaveBeenCalledOnce()
  push()
  for (let i = 6; i <= 7; i++) reject(children[i])
  expect(vi.mocked(spawn).mock.calls[8][1]).toContain('audio/x-raw,channels=2,rate=96000')
  output.stop()
})

it('bounds format retries, including automatic rate and depth', () => {
  const { children, push, reject, fallback } = setup()
  push(88200, 'S16LE')
  for (let i = 0; i < 4; i++) reject(children[i])
  expect(vi.mocked(spawn).mock.calls.map(([, args]) =>
    (args as string[]).find((v) => v.startsWith('audio/x-raw,channels=2'))
  )).toEqual([
    'audio/x-raw,channels=2,rate=88200,format=S16LE',
    'audio/x-raw,channels=2,rate=88200',
    'audio/x-raw,channels=2,format=S16LE',
    'audio/x-raw,channels=2'
  ])
  expect(fallback).toHaveBeenCalledTimes(1)
  push(0, 'auto')
  reject(children[4])
  expect(children).toHaveLength(5)
  expect(fallback).toHaveBeenCalledTimes(2)
})

it('ignores late events from a superseded output and gives the whole negotiation a single deadline', () => {
  const { children, push, reject, report, fallback } = setup()
  push()
  push(44100)
  children[0].stdout.write(caps + '96000\n')
  reject(children[0])
  vi.advanceTimersByTime(11900)
  reject(children[1])
  expect(children).toHaveLength(3)
  expect(report).not.toHaveBeenCalled()
  expect(fallback).not.toHaveBeenCalled()
  vi.advanceTimersByTime(100)
  expect(children[2].kill).toHaveBeenCalledOnce()
  expect(fallback).toHaveBeenCalledOnce()
})

it('does not retry a missing endpoint or renegotiate a failed live stream', () => {
  const { children, push, reject, fallback } = setup()
  push()
  children[0].stderr.write('GstWasapi2Sink:endpoint: Failed to open device')
  children[0].emit('close', 1)
  expect(fallback).toHaveBeenCalledOnce()
  push()
  children[1].stdout.write(caps + '96000\n')
  reject(children[1])
  expect(children).toHaveLength(2)
  expect(fallback).toHaveBeenCalledTimes(2)
})

it('每条协商管道最多预填两块静音，降档重试和就绪后各自独立', () => {
  const { children, push, reject, report, fallback, output } = setup()
  const check = (index: number) => {
    for (let i = 0; i < 100; i++) {
      push()
      const block = children[index].stdin.read()
      if (i < 2) expect(block).toEqual(Buffer.alloc(4096))
      else expect(block).toBeNull()
    }
  }
  check(0)
  reject(children[0])
  check(1)
  children[1].stdout.write(caps + '96000\n')
  push()
  expect(children[1].stdin.read()).toEqual(Buffer.alloc(4096, 1))
  expect(report).toHaveBeenCalledOnce()
  expect(fallback).not.toHaveBeenCalled()
  output.stop()
})

it('普通共享优先使用 Win32 输出，同一格式启动失败后交还原管道，不改端点和总时限', () => {
  const { output, device, children, report, fallback, reject } = setup()
  const send = () => output.push(7, 48000, 96000, 'S24LE', false, Buffer.alloc(4096, 1), device, 7, false)
  send()
  const calls = vi.mocked(spawn).mock.calls
  expect(calls[0][1]).toContain('wasapisink')
  expect(calls[0][1]).not.toContain('continue-on-error=false')
  expect(calls[0][2]?.env?.GST_PLUGIN_LOADING_WHITELIST).toBe('coreelements,audioconvert,audioresample,wasapi')
  expect(calls[0][2]?.env?.GST_REGISTRY).toMatch(/shared-registry\.bin$/)
  vi.advanceTimersByTime(11000)
  reject(children[0])
  send()
  expect(calls[1][1]).toContain('wasapi2sink')
  expect(calls[1][1]).toContain('continue-on-error=false')
  for (const [, args] of calls) {
    expect(args).toContain('device=' + device)
    expect(args).toContain('audio/x-raw,channels=2,rate=96000,format=S24LE')
    expect(args).toContain('quality=7')
  }
  children[0].stdout.write(caps + '96000\n')
  expect(report).not.toHaveBeenCalled()
  expect(fallback).not.toHaveBeenCalled()
  expect(children[1].stdin.read()).toEqual(Buffer.alloc(4096))
  vi.advanceTimersByTime(1000)
  expect(fallback).toHaveBeenCalledOnce()
  expect(children[1].kill).toHaveBeenCalledOnce()
})

it('共享管道就绪后断开不重播旧采样，低延迟和独占仍使用原管道', () => {
  const { output, device, children, fallback, push } = setup()
  const send = (fast: boolean) => output.push(7, 48000, 0, 'auto', false, Buffer.alloc(4096), device, 4, fast)
  send(false)
  children[0].stdout.write(caps + '48000\n')
  children[0].emit('close', 1)
  expect(fallback).toHaveBeenCalledOnce()
  expect(children).toHaveLength(1)
  send(true)
  push()
  for (const [, args] of vi.mocked(spawn).mock.calls.slice(1)) expect(args).toContain('wasapi2sink')
  output.stop()
})

it('共享管道积压先保持当前端点恢复一次，过期管道不能影响新输出', () => {
  const { output, device, children, report, fallback } = setup()
  const send = (session = 7) => output.push(session, 48000, 0, 'auto', false, Buffer.alloc(4096, 1), device, 4, false)
  const busy = (i: number) => {
    const proc = children[i]
    proc.stdout.write(caps + '48000\n')
    Object.defineProperty(proc.stdin, 'writableLength', { get: () => 48000 * 4 + 4096 })
  }
  send()
  busy(0)
  send()
  expect(children[0].kill).toHaveBeenCalledOnce()
  expect(report).toHaveBeenLastCalledWith('')
  expect(fallback).not.toHaveBeenCalled()
  send()
  expect(children[1].stdin.read()).toEqual(Buffer.alloc(4096))
  expect(output.reopens.at(-1)?.reason).toBe('backpressure')
  expect(vi.mocked(spawn).mock.calls[1][1]).toContain('device=' + device)
  children[0].emit('close', 1)
  busy(1)
  send()
  expect(fallback).toHaveBeenCalledOnce()
  send(8)
  busy(2)
  send(8)
  expect(fallback).toHaveBeenCalledOnce()
  output.stop()
})

it('普通共享仅在本次成功协商后复用插件索引，失败后恢复扫描', () => {
  const { output, device, children, reject, fallback } = setup()
  const send = (session: number) => output.push(session, 48000, 0, 'auto', false, Buffer.alloc(4096), device, 4, false)
  const registry = (n: number) => vi.mocked(spawn).mock.calls[n][2]?.env?.GST_REGISTRY_UPDATE
  send(7)
  expect(registry(0)).toBe('yes')
  send(8)
  children[0].stdout.write(caps + '48000\n')
  expect(registry(1)).toBe('yes')
  children[1].stdout.write(caps + '48000\n')
  output.stop('settings')
  send(8)
  expect(registry(2)).toBe('no')
  reject(children[2])
  expect(registry(3)).toBe('yes')
  children[3].stdout.write(caps + '48000\n')
  send(9)
  expect(registry(4)).toBe('yes')
  expect(fallback).not.toHaveBeenCalled()
  output.stop()
})
