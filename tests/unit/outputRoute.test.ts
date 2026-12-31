import { afterEach, expect, it, vi } from 'vitest'
import type { Bridge } from '../../src/shared/model'
import { compileWorklet } from '../helpers/audio-worklet'
import { outputRoute } from '../../src/renderer/src/audio/outputRoute'

const devices = vi.hoisted(() => ({
  update: vi.fn(), changing: vi.fn(), connected: vi.fn(), failed: vi.fn(), dispose: vi.fn()
}))
vi.mock('../../src/renderer/src/audio/deviceRoute', () => ({ deviceRoute: () => devices }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function fixture() {
  const nodes: Tap[] = []
  class Tap extends EventTarget {
    port = { close: vi.fn(), postMessage: vi.fn(), onmessage: null as null | ((event: { data: { token: number; bytes: Uint8Array } }) => void) }
    connect = vi.fn()
    disconnect = vi.fn()
    constructor() {
      super()
      nodes.push(this)
    }
  }
  vi.stubGlobal('AudioWorkletNode', Tap)
  const pcm = vi.fn()
  const ctx = { sampleRate: 48000, destination: {}, setSinkId: vi.fn(async () => {}) }
  const fade = { connect: vi.fn(), disconnect: vi.fn() }
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  const ready = { promise, resolve }
  let token: number | undefined = 3
  const output = outputRoute({ pcm } as unknown as Bridge, ctx as unknown as AudioContext,
    fade as unknown as AudioNode, ready.promise, () => token)
  return { ctx, nodes, output, pcm, ready, playing: (value?: number) => { token = value } }
}

it('原生输出尚未就绪就切回浏览器，不连接过期的采集器', async () => {
  const { output, nodes, ready } = fixture()
  output.select('native', true)
  output.select('speaker', true)
  ready.resolve()
  await ready.promise
  expect(nodes).toHaveLength(0)
  expect(devices.connected).toHaveBeenCalledExactlyOnceWith('speaker')
  expect(output.version).toBe(2)
  output.dispose()
})

it('切歌、暂停、切换设备和释放后都不会转发旧节点的 PCM', async () => {
  const { output, nodes, ready, pcm, playing } = fixture()
  output.select('native', true)
  ready.resolve()
  await ready.promise
  const tap = nodes[0]
  const receive = tap.port.onmessage!
  const bytes = new Uint8Array(4096)
  receive({ data: { token: 3, bytes } })
  expect(pcm).toHaveBeenCalledExactlyOnceWith(3, 48000, bytes)
  playing(4)
  receive({ data: { token: 3, bytes } })
  playing()
  receive({ data: { token: 4, bytes } })
  playing(4)
  output.select('speaker', true)
  receive({ data: { token: 4, bytes } })
  output.select('native', true)
  output.dispose()
  receive({ data: { token: 4, bytes } })
  tap.dispatchEvent(new Event('processorerror'))
  expect(pcm).toHaveBeenCalledTimes(1)
  expect(tap.port.onmessage).toBeNull()
  expect(tap.port.close).toHaveBeenCalledOnce()
  expect(tap.disconnect).toHaveBeenCalledTimes(1)
  expect(devices.failed).not.toHaveBeenCalled()
  expect(devices.dispose).toHaveBeenCalledTimes(1)
})

it('原生采集失败时关闭消息端口，重新绑定和释放不会重复清理已失效的节点', async () => {
  const { output, nodes, ready } = fixture()
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  output.select('native', true)
  ready.resolve()
  await ready.promise
  const tap = nodes[0]
  tap.dispatchEvent(new Event('processorerror'))
  expect(tap.port.onmessage).toBeNull()
  expect(tap.port.close).toHaveBeenCalledOnce()
  expect(errors).toHaveBeenCalledExactlyOnceWith('PCM processing failed')
  expect(devices.failed).toHaveBeenCalledExactlyOnceWith(true)
  output.select('speaker', true)
  output.select('native', true)
  await ready.promise
  expect(nodes).toHaveLength(2)
  output.dispose()
  expect(tap.disconnect).toHaveBeenCalledOnce()
  expect(nodes[1].port.close).toHaveBeenCalledOnce()
})

it('切换或释放输出后忽略旧设备迟到的错误，当前设备的失败仍上报', async () => {
  const { output, ctx, ready } = fixture()
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const late = ready.promise.then(() => { throw Error('old') })
  ctx.setSinkId.mockReturnValueOnce(late)
  output.select('old', true)
  output.select('speaker', true)
  ready.resolve()
  await late.catch(() => {})
  expect(errors).not.toHaveBeenCalled()
  expect(devices.failed).not.toHaveBeenCalled()
  ctx.setSinkId.mockRejectedValueOnce(Error('current'))
  output.select('missing', true)
  await Promise.resolve()
  expect(errors).toHaveBeenCalledExactlyOnceWith('Output failed', 'Error')
  expect(devices.failed).toHaveBeenCalledExactlyOnceWith(false)
  ctx.setSinkId.mockRejectedValueOnce(Error('closed'))
  output.select('last', true)
  output.dispose()
  await Promise.resolve()
  expect(errors).toHaveBeenCalledOnce()
  expect(devices.failed).toHaveBeenCalledOnce()
})

it('原生转浏览器立即关闭采集端口，再次切回时拒绝同一曲目的旧消息', async () => {
  const { output, nodes, ready, pcm } = fixture()
  ready.resolve()
  output.select('native', true)
  await ready.promise
  const old = nodes[0]
  const late = old.port.onmessage!
  output.select('', true)
  expect(old.port.postMessage).toHaveBeenLastCalledWith(null)
  expect(old.port.close).toHaveBeenCalledAfter(old.port.postMessage)
  expect(old.port.close).toHaveBeenCalledOnce()
  expect(old.disconnect).toHaveBeenCalledOnce()
  output.select('native', true)
  await ready.promise
  expect(nodes).toHaveLength(2)
  const event = { data: { token: 3, bytes: new Uint8Array(4096) } }
  late(event)
  expect(pcm).not.toHaveBeenCalled()
  nodes[1].port.onmessage!(event)
  expect(pcm).toHaveBeenCalledOnce()
  output.dispose()
  expect(nodes[1].port.close).toHaveBeenCalledOnce()
})

it('恢复输出期间主动换设备，原设备失败不再触发重试告警', async () => {
  const { output, ctx, ready } = fixture()
  output.select('before', true)
  await Promise.resolve()
  ctx.setSinkId.mockReturnValueOnce(ready.promise.then(() => { throw Error('old') }))
  const recovery = output.recover()
  output.select('after', true)
  ready.resolve()
  await expect(recovery).resolves.toBeUndefined()
  expect(devices.failed).not.toHaveBeenCalled()
  output.dispose()
})

it('采集暂停可重新启动，退出丢弃半块并停止无输入时的音频处理', async () => {
  const load = await compileWorklet('signal')
  type Tap = {
    port: { onmessage: ((event: { data: number | null }) => void) | null; postMessage: ReturnType<typeof vi.fn> }
    process: (inputs: Float32Array[][]) => boolean
  }
  let tap!: Tap
  load<new () => Tap>(48000, (key, Processor) => {
    if (key === 'light-tap') tap = new Processor()
  })
  const send = (data: number | null) => tap.port.onmessage!({ data })
  const post = tap.port.postMessage = vi.fn()
  const frames = [[new Float32Array(256), new Float32Array(256)]]
  send(1)
  expect(tap.process(frames)).toBe(true)
  send(-1)
  expect(tap.process([[]])).toBe(true)
  send(2)
  tap.process(frames)
  expect(post).not.toHaveBeenCalled()
  tap.process(frames)
  expect(post).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ token: 2 }), expect.any(Array))
  tap.process(frames)
  send(null)
  expect(tap.port.onmessage).toBeNull()
  expect(tap.process([])).toBe(false)
  expect(post).toHaveBeenCalledOnce()
})
