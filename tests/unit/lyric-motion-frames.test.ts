import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { lyricFrame, rowDuration, rowSpring, rowDelay, handoffSpring, sustainedGlyph } from '../../src/core/motion'

const pts = readFileSync('docs/reports/data/lyrics-native-frames.csv', 'utf8')
  .trim().split(/\r?\n/).slice(1).map(line => line.split(','))
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

it('does not roll back when a media frame crosses the lookahead limit', () => {
  const snapshot = 2.597923
  const accepted = lyricFrame(snapshot, 2.620907, snapshot, 1)
  expect(lyricFrame(snapshot, 2.66, accepted, 1)).toBe(accepted)
  expect(lyricFrame(2.658875, 2.6615, accepted, 1)).toBe(2.6615)
  for (const rate of [0.5, 1, 2]) {
    const first = lyricFrame(3, 3 + 0.04 * rate, 0, rate)
    expect(first).toBeGreaterThan(3)
    expect(lyricFrame(3, 3 + 0.06 * rate, first, rate)).toBe(first)
    expect(lyricFrame(3, 3 + 0.03 * rate, first, rate)).toBe(first)
    expect(lyricFrame(3, 50, 60, rate)).toBe(3)
    // The seeking event clears the held sample even for a tiny backward seek.
    expect(lyricFrame(3, 3, 0, rate)).toBe(3)
  }
})

it('checks both spring paths against the archived native presentation timestamps', () => {
  for (const section of ['advance', 'handoff']) {
    const normal = section === 'advance'
    const keys = normal ? rowSpring : handoffSpring
    const origin = normal ? 5939 + rowDelay(1) : 4202
    const errors = pts.filter(row => row[0] === section).map(row => {
      const t = Math.min(1, Math.max(0, (Number(row[1]) - origin) / rowDuration)) * (keys.length - 1)
      const left = Math.floor(t)
      const value = keys[left] + (t - left) * ((keys[left + 1] ?? 0) - keys[left])
      return Math.abs(value - Number(row[12]))
    })
    expect(errors).toHaveLength(normal ? 54 : 48)
    expect(mean(errors)).toBeLessThan(0.003)
    expect(Math.max(...errors)).toBeLessThan(0.006)
  }
})

it('keeps the first crest and delays the last on long notes without increasing amplitude', () => {
  for (const n of [2, 4, 5, 12, 20]) {
    for (const duration of [1000, 1750, 2500, 3210]) {
      let last = 0
      for (let i = 0; i < n; i++) {
        const lifts = Array.from({ length: 1001 }, (_, j) =>
          -sustainedGlyph(j / 1000, i, n, 0, duration).offset)
        const peak = Math.max(...lifts)
        const phase = lifts.indexOf(peak) / 1000
        expect(peak).toBeCloseTo(0.14, 5)
        expect(phase).toBeGreaterThan(last)
        if (i === 0) expect(phase).toBe(0.6)
        last = phase
      }
      expect(last).toBeGreaterThanOrEqual(0.88)
      expect(last).toBeLessThanOrEqual(0.95)
      expect(sustainedGlyph(1, n - 1, n, 310, duration)).toEqual({ offset: -0.066, scale: 1, glow: 0 })
    }
  }
})

it('compares lift shape at 198 historical frames independently of font size', () => {
  // Offset in em and image displacement in cap heights have different units.
  // Normalize each full trace by its own peak before comparing the shape.
  const rows = pts.filter(row => row[0] === 'sustain')
  const ref = rows.map(row => Number(row[6]))
  const actual = rows.map(row => {
    const phase = Math.max(0, (Number(row[1]) - 1250) / 3210)
    return -sustainedGlyph(phase, Number(row[2]) - 1, 5, 0, 3210).offset
  })
  const peak = Math.max(...actual)
  const target = Math.max(...ref)
  const errors = actual.map((v, i) => Math.abs(v / peak - ref[i] / target))
  expect(errors).toHaveLength(198 * 5)
  expect(mean(errors)).toBeLessThan(0.03)
  expect(mean(errors.filter((_, i) => rows[i][2] === '5'))).toBeLessThan(0.025)
})
