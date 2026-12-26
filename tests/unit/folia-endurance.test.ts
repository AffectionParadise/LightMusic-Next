import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { retireStage } from '../../src/folia/retireStage'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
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
    setEmbeddedRate(limit: number, idle: boolean): void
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
  mountEmbedded(frame as unknown as HTMLIFrameElement, '<!doctype html><script src="main.js"></script>')
  const script = frame.srcdoc.match(/^<!doctype html><script>(.*)<\/script><script src=/s)
  expect(script).toBeTruthy()
  runInNewContext(script![1], { window })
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
  window.cancelAnimationFrame(loop!)
  expect(queue.size).toBe(0)
})
