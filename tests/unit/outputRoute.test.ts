import { afterEach, expect, it, vi } from 'vitest'
import type { Bridge } from '../../src/shared/model'
import { outputRoute } from '../../src/renderer/src/audio/outputRoute'

const devices = vi.hoisted(() => ({
  update: vi.fn(), changing: vi.fn(), connected: vi.fn(), failed: vi.fn(), dispose: vi.fn()
}))
vi.mock('../../src/renderer/src/audio/deviceRoute', () => ({ deviceRoute: () => devices }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function fixture() {
  const nodes: Tap[] = []
  class Tap extends EventTarget {
    port = { postMessage: vi.fn(), onmessage: null as null | ((event: { data: { token: number; bytes: Uint8Array } }) => void) }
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
  return { nodes, output, pcm, ready, playing: (value?: number) => { token = value } }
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
  expect(tap.disconnect).toHaveBeenCalledTimes(1)
  expect(devices.failed).not.toHaveBeenCalled()
  expect(devices.dispose).toHaveBeenCalledTimes(1)
})
