import { describe, expect, it } from 'vitest'
import { visibleRegions, hintRegion } from '../../src/shared/hintRegions'

describe('Display clipping for tooltips', () => {
  const first = { x: 0, y: 0, width: 1440, height: 900 }
  const second = { x: -1600, y: -200, width: 1600, height: 1000 }
  const window = { x: -400, y: 0, width: 1000, height: 800 }
  const view = { left: 0, top: 0, right: 800, bottom: 640 }
  const rect = (left: number) => ({ left, top: 80, right: left + 40, bottom: 112 })
  it('keeps a full window on the fast path even on a negative-coordinate monitor', () => {
    expect(visibleRegions({ ...window, x: -1300 }, [first, second])).toBeNull()
    expect(visibleRegions({ ...window, x: 350 }, [first, second])).toBeNull()
  })
  it('clips a window crossing a negative origin independently of the UI zoom', () => {
    const parts = visibleRegions(window, [first, second])!
    expect(parts).toEqual([
      [0.4, 0, 1, 1],
      [0, 0, 0.4, 1]
    ])
    expect(hintRegion(view, rect(295), parts, 800, 640)).toEqual({ ...view, right: 320 })
    expect(hintRegion(view, rect(305), parts, 800, 640)).toEqual({ ...view, left: 320 })
    expect(hintRegion(view, rect(300), parts, 800, 640)).toEqual(
      hintRegion(view, rect(300), [...parts].reverse(), 800, 640)
    )
  })
  it('respects a clipped visual viewport and gaps under a shorter display', () => {
    const parts = visibleRegions({ ...window, y: 100 }, [first, second])!
    const limited = { ...view, left: 25, top: 16 }
    expect(hintRegion(limited, rect(40), parts, 800, 640)).toEqual({ ...limited, right: 320, bottom: 560 })
    expect(hintRegion(limited, { ...rect(40), top: 570, bottom: 590 }, parts, 800, 640)).toBeUndefined()
  })
  it('rejects stale targets on an unplugged screen until the window moves back', () => {
    const parts = visibleRegions(window, [first])!
    expect(hintRegion(view, rect(100), parts, 800, 640)).toBeUndefined()
    expect(visibleRegions({ ...window, x: -1300 }, [first])).toEqual([])
    expect(visibleRegions({ ...window, x: 40 }, [first])).toBeNull()
  })
  it('handles stacked monitors and a change of desktop origin', () => {
    const above = { ...first, y: -900 }
    const pos = { ...window, x: 0, y: -400 }
    expect(visibleRegions(pos, [above, first])).toEqual([
      [0, 0, 1, 0.5],
      [0, 0.5, 1, 1]
    ])
    expect(visibleRegions({ ...pos, y: 500 }, [first, { ...first, y: 900 }])).toEqual(
      visibleRegions(pos, [above, first])
    )
  })
})
