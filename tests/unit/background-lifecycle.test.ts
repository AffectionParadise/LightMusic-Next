import { describe, expect, it } from 'vitest'
import { createBackgroundLifecycle } from '../../src/core/backgroundLifecycle'

describe('background lifecycle', () => {
  it('reuses a stable background key without opening another transition', () => {
    const lifecycle = createBackgroundLifecycle()
    const first = lifecycle.begin('cover:a', 10)
    expect(first).toMatchObject({ changed: true, reused: false, retainingPrevious: false })
    expect(lifecycle.markFirstFrame(first.generation, 24)).toBe(true)

    const again = lifecycle.begin('cover:a', 50)
    expect(again).toMatchObject({ generation: first.generation, changed: false, reused: true })
    expect(lifecycle.snapshot(50)).toMatchObject({ phase: 'visible', retainingPrevious: false })
  })

  it('keeps the old layer until the replacement submits its first frame', () => {
    const lifecycle = createBackgroundLifecycle({ fadeDuration: 200 })
    const old = lifecycle.begin('cover:a', 0)
    lifecycle.markFirstFrame(old.generation, 10)
    const next = lifecycle.begin('cover:b', 20)

    expect(lifecycle.snapshot(80)).toMatchObject({
      phase: 'waiting',
      generation: old.generation,
      pendingGeneration: next.generation,
      retainingPrevious: true
    })
    expect(lifecycle.markFirstFrame(next.generation, 100)).toBe(true)
    expect(lifecycle.snapshot(100)).toMatchObject({ phase: 'fading', generation: next.generation, fadeProgress: 0 })
    expect(lifecycle.snapshot(220)).toMatchObject({ phase: 'fading', fadeProgress: 0.6 })
    expect(lifecycle.snapshot(320)).toMatchObject({ phase: 'visible', retainingPrevious: false, fadeProgress: 1 })
  })

  it('falls back when the first frame misses its deadline and has no old layer', () => {
    const lifecycle = createBackgroundLifecycle({ firstFrameTimeout: 40 })
    const next = lifecycle.begin('fluid:new', 100)
    expect(lifecycle.expire(139)).toBe(false)
    expect(lifecycle.snapshot(139).phase).toBe('waiting')
    expect(lifecycle.expire(140)).toBe(true)
    expect(lifecycle.snapshot(140)).toMatchObject({
      phase: 'fallback',
      generation: next.generation,
      fallback: true,
      retainingPrevious: false
    })
    expect(lifecycle.markFirstFrame(next.generation, 160)).toBe(false)
  })

  it('drops a timed-out replacement while retaining the visible old layer', () => {
    const lifecycle = createBackgroundLifecycle({ firstFrameTimeout: 40 })
    const old = lifecycle.begin('theme:old', 0)
    lifecycle.markFirstFrame(old.generation, 1)
    const next = lifecycle.begin('theme:slow', 10)

    expect(lifecycle.expire(50)).toBe(false)
    expect(lifecycle.snapshot(50)).toMatchObject({
      phase: 'visible',
      generation: old.generation,
      pendingGeneration: undefined,
      retainingPrevious: false
    })
    expect(lifecycle.markFirstFrame(next.generation, 60)).toBe(false)
  })

  it('starts the first-frame deadline on visibility and retries a fallback with the same key', () => {
    const lifecycle = createBackgroundLifecycle({ firstFrameTimeout: 40 })
    const first = lifecycle.begin('hidden', 0)
    expect(lifecycle.resume(first.generation, 5030.5)).toBe(5070.5)
    expect(lifecycle.expire(5070)).toBe(false)
    expect(lifecycle.isPending(first.generation)).toBe(true)
    expect(lifecycle.expire(5071)).toBe(true)
    const retry = lifecycle.begin('hidden', 5080)
    expect(retry).toMatchObject({ reused: false, retainingPrevious: true })
    expect(lifecycle.resume(first.generation, 5081)).toBeUndefined()
    expect(lifecycle.markFirstFrame(first.generation, 5082)).toBe(false)
    expect(lifecycle.markFirstFrame(retry.generation, 5083)).toBe(true)
    expect(lifecycle.snapshot(5300)).toMatchObject({ generation: retry.generation, phase: 'visible' })
  })

  it('rejects stale callbacks after a rapid A to B to A switch', () => {
    const lifecycle = createBackgroundLifecycle()
    const a = lifecycle.begin('a', 0)
    lifecycle.markFirstFrame(a.generation, 1)
    const b = lifecycle.begin('b', 2)
    const aAgain = lifecycle.begin('a', 3)

    expect(aAgain.generation).not.toBe(b.generation)
    expect(lifecycle.markFirstFrame(b.generation, 4)).toBe(false)
    expect(lifecycle.markFirstFrame(aAgain.generation, 5)).toBe(true)
    expect(lifecycle.snapshot(5)).toMatchObject({ generation: aAgain.generation, phase: 'fading' })
  })
})
