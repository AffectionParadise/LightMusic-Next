import { describe, expect, it } from 'vitest'
import { flowCurve, flowDelay, flowDuration, noteMotion, noteRun } from '../../src/core/lyricify'
import { paintedProgress, paintWords } from '../../src/core/lyricLayout'
import { effectProfile, nativeLyrics } from '../../src/shared/effectProfiles'

describe('Lyricify Motion', () => {
  it('follows the measured travel, easing to a stop without rebound', () => {
    expect([-1, 0, 1, 2, 3, 4, 5, 9].map(flowDelay)).toEqual([0, 0, 60, 120, 180, 240, 300, 300])
    expect(flowCurve[0]).toBe(1)
    expect(flowCurve.at(-1)).toBe(0)
    expect(flowCurve.every((y, i) => !i || y <= flowCurve[i - 1])).toBe(true)
    // Relative position of the incoming baseline measured every 100 ms.
    for (const [i, y] of [470, 420, 363, 335, 326, 324].entries()) {
      const index = Math.round(((i * 100) / flowDuration) * (flowCurve.length - 1))
      expect(Math.abs(flowCurve[index] - (y - 324) / (470 - 324))).toBeLessThan(0.08)
    }
  })

  it('moves the crest across the word and settles above the unsung baseline', () => {
    const lead = noteMotion(1.5, 3, 0, 5)
    const tail = noteMotion(1.5, 3, 4, 5)
    expect(lead.offset).toBeLessThan(tail.offset)
    expect(lead.scale).toBeGreaterThan(1.12)
    expect(lead.glow).toBeGreaterThan(tail.glow)
    expect(noteMotion(2.6, 3, 0, 5).scale).toBeLessThan(noteMotion(2.6, 3, 4, 5).scale)
    expect(noteMotion(3.4, 3, 4, 5)).toEqual({ scale: 1, offset: -0.09, glow: 0 })
    expect(noteMotion(-0.1, 3)).toEqual({ scale: 1, offset: 0, glow: 0 })
    expect(noteMotion(1, 2).scale).toBeGreaterThan(1.12)
    expect(noteMotion(0.12, 0.24).scale).toBe(1)
    expect(noteMotion(1, 2, 0, 1, false).scale).toBe(1)
  })

  it('keeps adjacent glyphs touching at their boxes without overlap', () => {
    const letters = [0.25, 0.08, 0.32, 0.35].map((share) => ({ share }))
    const wave = noteRun(1.7, 3, letters)
    const shifts = wave.map(({ scale, x }, i) => [
      (x - (scale - 1) / 2) * letters[i].share,
      (x + (scale - 1) / 2) * letters[i].share
    ])
    for (let i = 1; i < shifts.length; i++) expect(shifts[i - 1][1]).toBeCloseTo(shifts[i][0], 8)
    expect(shifts[0][0]).toBeCloseTo(-shifts.at(-1)![1], 8)
  })

  it('joins contiguous syllables while preserving their uneven highlight clocks and pauses', () => {
    const parts = [
      { text: 'Slow', startTime: 0, endTime: 2 },
      { text: 'ly', startTime: 2.1, endTime: 2.6 }
    ]
    const measure = (t: string) => t.length
    const run = paintWords(parts, 99, measure, true)
    expect(run.map((w) => w.text)).toEqual(['Slowly'])
    expect(paintedProgress(run, 0, 1)).toBeCloseTo(2 / 6)
    expect(paintedProgress(run, 0, 2.05)).toBeCloseTo(4 / 6)
    expect(paintedProgress(run, 0, 2.35)).toBeCloseTo(5 / 6)
    expect(paintWords(parts, 99, measure)).toHaveLength(2)
    expect(paintWords(parts, 4, measure, true).every((w) => !!w.fragment)).toBe(true)
    for (const second of [{ text: ' ly' }, { startTime: 2.4 }, { text: '灯' }])
      expect(paintWords([parts[0], { ...parts[1], ...second }], 99, measure, true)).toHaveLength(2)
    expect(
      paintWords(
        [
          { ...parts[0], text: 'سا' },
          { ...parts[1], text: 'عة' }
        ],
        99,
        measure,
        true
      )
    ).toHaveLength(1)
  })

  it('keeps both player layouts outside Folia settings', () => {
    for (const id of ['normal', 'lyricify']) {
      expect(nativeLyrics(id)).toBe(true)
      expect(effectProfile(id, { opacity: 0.5 })).toBeUndefined()
    }
    expect(effectProfile('tune', { opacity: 0.5 })).toEqual({ opacity: 0.5 })
  })
})
