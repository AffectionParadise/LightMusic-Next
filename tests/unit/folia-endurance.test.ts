import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { retireStage } from '../../src/folia/retireStage'
import { setSoftwarePlayback } from '../../src/folia/pixiPausedFrames'
import { machiPlaybackQuality } from '../../src/folia/retireContext'
import { stageFrameRate } from '../../src/folia/foliumPacing'

it('内嵌页只为真实连接的 WebGL2 画布报到，丢失或离开时撤销能力', async () => {
  const modulePath = '../../src/folia/embeddedFrames.js'
  const { mountEmbedded } = await import(modulePath)
  setSoftwarePlayback(true)
  const events: Record<string, () => void> = {}
  const postMessage = vi.fn()
  let lost = true
  class Canvas {
    isConnected = false
    getContext(_kind: string) { return { isContextLost: () => lost } }
    addEventListener(name: string, fn: () => void) { events[name] = fn }
  }
  const original = Canvas.prototype.getContext
  const window = {
    HTMLCanvasElement: Canvas, WebGL2RenderingContext: class {}, parent: { postMessage },
    requestAnimationFrame: vi.fn(), cancelAnimationFrame: vi.fn(),
    addEventListener(name: string, fn: () => void) { events[name] = fn }
  }
  const frame = { srcdoc: '', dataset: {}, addEventListener: vi.fn() }
  mountEmbedded(frame, '<script src="stage.js"></script>')
  runInNewContext(frame.srcdoc.match(/^<script>(.*)<\/script><script src=/s)![1], { window })
  const canvas = new Canvas()
  canvas.getContext('webgl2')
  canvas.isConnected = true
  canvas.getContext('webgl2')
  lost = false
  canvas.getContext('2d')
  expect(postMessage).not.toHaveBeenCalled()
  canvas.getContext('webgl2')
  expect(Canvas.prototype.getContext).toBe(original)
  expect(postMessage).toHaveBeenCalledWith({ lmEmbeddedGL2: true }, '*')
  events.webglcontextlost!()
  events.pagehide!()
  expect(postMessage).toHaveBeenLastCalledWith({ lmEmbeddedGL2: false }, '*')
})

it('Intel 的软件渲染器遮住虚拟显卡名称时仍检查原生 Metal 设备', async () => {
  const modulePath = '../helpers/folia-machine.mjs'
  const { virtualGraphics } = await import(modulePath)
  const renderer = 'ANGLE (Google, SwiftShader Device)'
  expect(virtualGraphics('Macmini6,2', renderer, 'Apple Paravirtual device')).toBe(true)
  expect(virtualGraphics('Macmini6,2', renderer, 'Intel Iris, Virtual GPU')).toBe(true)
  expect(virtualGraphics('Macmini6,2', renderer, undefined)).toBe(false)
  expect(virtualGraphics('VirtualMac2,1', renderer, '')).toBe(true)
  expect(virtualGraphics('Macmini6,2', 'ANGLE (Apple Paravirtual device)', '')).toBe(true)
  expect(virtualGraphics('Macmini6,2', 'ANGLE (Intel Iris)', 'Intel Iris')).toBe(false)
})

it('同一舞台换词不重复重排待绘帧，变档、解除限帧和新舞台仍独立生效', () => {
  const install = vi.fn()
  const change = stageFrameRate(install)
  change(15)
  for (let i = 0; i < 28; i++) change(15)
  change(24)
  change(24)
  change(0)
  change(undefined)
  stageFrameRate(install)(0)
  change(15)
  expect(install.mock.calls).toEqual([[15], [24], ['off'], ['off'], [15]])
})

afterEach(() => {
  setSoftwarePlayback(false)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('低并发软件光栅只收紧町景内部画布，保留更小的设置和硬件分辨率', () => {
  const input = Object.freeze({ dof: false, pixelRatio: 0.5, inkScale: 1 })
  expect(machiPlaybackQuality(input, 2)).toBe(input)
  setSoftwarePlayback(true)
  expect(machiPlaybackQuality(input, 4)).toEqual({ ...input, pixelRatio: 0.375 })
  expect(machiPlaybackQuality(input, 4, 1000 * 800).pixelRatio).toBeCloseTo(Math.sqrt(0.1))
  expect(machiPlaybackQuality(input, 4, 2000 * 1000).pixelRatio).toBe(0.25)
  expect(machiPlaybackQuality(input, 8, 2000 * 1000)).toBe(input)
  expect(machiPlaybackQuality(input, 8)).toBe(input)
  expect(machiPlaybackQuality(input, 0)).toBe(input)
  const smaller = { ...input, pixelRatio: 0.25 }
  expect(machiPlaybackQuality(smaller, 4)).toBe(smaller)
  expect(input.pixelRatio).toBe(0.5)
})

it('町景小型软件设备保留后期抗锯齿和阴影，较低的阴影尺寸与关闭设置不提高', () => {
  const quality = Object.freeze({ dof: false, pixelRatio: 0.25, samples: 4, postAA: 'smaa', shadowMapSize: 2048 })
  expect(machiPlaybackQuality(quality, 4)).toBe(quality)
  setSoftwarePlayback(true)
  expect(machiPlaybackQuality(quality, 4)).toEqual({ ...quality, samples: 0, shadowMapSize: 512 })
  expect(machiPlaybackQuality(quality, 8)).toBe(quality)
  for (const shadowMapSize of [0, 256, 512]) {
    const low = { ...quality, samples: 0, shadowMapSize }
    expect(machiPlaybackQuality(low, 2)).toBe(low)
  }
  expect(quality.samples).toBe(4)
  expect(quality.shadowMapSize).toBe(2048)
})

it('软件播放禁用町景景深，不改写当前调校，切回硬件恢复', () => {
  const quality = Object.freeze({ dof: true, samples: 0 })
  setSoftwarePlayback(true)
  expect(machiPlaybackQuality(quality)).toEqual({ dof: false, samples: 0 })
  setSoftwarePlayback(false)
  expect(machiPlaybackQuality(quality)).toBe(quality)
  expect(quality.dof).toBe(true)
})

it('defers GL release until parallel linking finishes and stops after one release', () => {
  vi.useFakeTimers()
  const releaseWhenReady = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  const stage = { isContextLost: false, releaseWhenReady }
  retireStage(stage)
  expect(releaseWhenReady).not.toHaveBeenCalled()
  vi.advanceTimersByTime(32)
  expect(releaseWhenReady).toHaveBeenCalledTimes(1)
  vi.runAllTimers()
  expect(releaseWhenReady).toHaveBeenCalledTimes(2)
})

it('abandons lost contexts and bounds the number of polls for an unresponsive driver', () => {
  vi.useFakeTimers()
  const stalled = { isContextLost: false, releaseWhenReady: vi.fn(() => false) }
  const lost = { isContextLost: true, releaseWhenReady: vi.fn(() => false) }
  retireStage(lost)
  retireStage(stalled)
  vi.advanceTimersByTime(16000)
  expect(lost.releaseWhenReady).not.toHaveBeenCalled()
  expect(stalled.releaseWhenReady.mock.calls.length).toBeGreaterThan(1)
  expect(stalled.releaseWhenReady.mock.calls.length).toBeLessThan(70)
  expect(vi.getTimerCount()).toBe(0)
})

it('limits only mounted frames, follows pause and resume, and respects rAF cancellation', async () => {
  const { mountEmbedded, setEmbeddedRate } = await vi.importActual<{
    mountEmbedded(frame: HTMLIFrameElement, html: string): void
    setEmbeddedRate(limit: number, idle: boolean, preview?: boolean): void
  }>('../../src/folia/embeddedFrames.js')
  const parent = {}
  let receive: (event: { source: object; data: unknown }) => void
  const queue = new Map<number, FrameRequestCallback>()
  let next = 0
  const window = {
    parent,
    requestAnimationFrame(fn: FrameRequestCallback) {
      queue.set(++next, fn)
      return next
    },
    cancelAnimationFrame: (id: number) => queue.delete(id),
    addEventListener: (_: string, fn: typeof receive) => {
      receive = fn
    }
  }
  const frame = {
    dataset: {},
    srcdoc: '',
    addEventListener: vi.fn(),
    contentWindow: { postMessage: (data: unknown) => receive({ source: parent, data }) }
  }
  const tick = (time: number) => {
    for (const [key, fn] of [...queue]) {
      queue.delete(key)
      fn(time)
    }
  }
  vi.stubGlobal('document', { querySelectorAll: () => [] })
  setEmbeddedRate(24, false)
  setSoftwarePlayback(true)
  mountEmbedded(frame as unknown as HTMLIFrameElement, '<!doctype html><script src="main.js"></script>')
  const script = frame.srcdoc.match(/^<!doctype html><script>(.*)<\/script><script src=/s)
  expect(script).toBeTruthy()
  runInNewContext(script![1], { window })
  expect(Object.getOwnPropertyDescriptor(window, '__lmSoftwarePlayback')).toMatchObject({
    value: true, writable: false, configurable: false
  })
  vi.stubGlobal('document', { querySelectorAll: () => [frame] })
  const times: number[] = []
  let loop: number
  const draw = (t: number) => {
    times.push(t)
    window.cancelAnimationFrame(second)
    loop = window.requestAnimationFrame(draw)
  }
  window.requestAnimationFrame(draw)
  const second = window.requestAnimationFrame(() => times.push(-1))
  tick(10)
  receive!({ source: {}, data: { foliaRate: 0 } })
  tick(20)
  tick(52)
  setEmbeddedRate(24, true)
  tick(96)
  tick(119)
  setEmbeddedRate(0, false)
  tick(120)
  expect(times).toEqual([10, 52, 119, 120])
  // 直接执行写入 srcdoc 的脚本，确保预览上限既能传给已挂载的文档，也能覆盖不限帧。
  for (const [limit, paused, preview, expected] of [
    [60, false, true, 30], [0, false, true, 30], [60, true, true, 15],
    [24, false, true, 24], [60, false, false, 60]
  ] as const) {
    setEmbeddedRate(limit, paused, preview)
    const before = times.length
    const start = times.at(-1)! + 500
    for (let i = 0; i < 60; i++) tick(start + i * 1000 / 60)
    expect(times.length - before).toBe(expected)
  }
  setEmbeddedRate(0, false)
  window.cancelAnimationFrame(loop!)
  expect(queue.size).toBe(0)
})
