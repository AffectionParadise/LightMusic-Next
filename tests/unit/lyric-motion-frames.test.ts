import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { missedEntrance, readerClock } from '../../src/renderer/src/features/lyrics/readerClock'
import {
  duetRowCurve, duetRowDuration, duetHold, duetLift,
  lyricFrame, rowDuration, rowSpring, rowDelay, handoffSpring, sustainedGlyph,
  wideRowDuration, wideRowCurve, wideRowDelay, wideGlyph
} from '../../src/core/motion'

const pts = readFileSync('docs/reports/data/lyrics-native-frames.csv', 'utf8')
  .trim().split(/\r?\n/).slice(1).map(line => line.split(','))
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

const landscape = readFileSync('docs/reports/data/lyrics-landscape-frames.csv', 'utf8')
  .trim().split(/\r?\n/).slice(1).map(line => line.split(','))

const duet = readFileSync('docs/reports/data/lyrics-coral-frames.csv', 'utf8')
  .trim().split(/\r?\n/).slice(1).map(line => line.split(','))

it('matches each recorded halfway frame and reduces the error over the whole handoff', () => {
  expect(duetRowCurve[0]).toBe(1)
  expect(duetRowCurve.at(-1)).toBe(0)
  expect(duetRowCurve.every((v, i) => !i || v < duetRowCurve[i - 1])).toBe(true)
  for (const [segment, delay] of [
    ['scroll11', 0], ['scroll13', duetHold(9, 3, 2500)], ['scroll21', duetHold(4, 7, 3070)]
  ] as const) {
    const rows = duet.filter(r => r[0] === segment)
    expect(rows).toHaveLength(31)
    const position = (ms: number) => {
      const t = Math.max(0, Math.min(1, ms / duetRowDuration)) * (duetRowCurve.length - 1)
      const i = Math.floor(t)
      const a = duetRowCurve[i]
      return a + (t - i) * ((duetRowCurve[i + 1] ?? a) - a)
    }
    // Keep the previous fixed-delay recording as an independent baseline.
    for (const r of rows) expect(position(+r[3] - (delay ? 300 : 0))).toBeCloseTo(+r[6], 4)
    const now = rows.map(r => position(+r[3] - delay))
    const errors = rows.map((r, i) => Math.abs(now[i] - Number(r[4])))
    expect(now.findIndex(p => p <= 0.5)).toBe(rows.findIndex(r => +r[4] <= 0.5))
    expect(mean(errors)).toBeLessThan(0.02)
    expect(Math.max(...errors)).toBeLessThan(0.1)
    if (delay) expect(mean(errors)).toBeLessThan(mean(rows.map(r => Math.abs(+r[6] - +r[4]))))
    expect(mean(errors)).toBeLessThan(mean(rows.map(r => Math.abs(+r[5] - +r[4]))))
  }
})

it('allows the exit to finish and preserves the equal-length handoff', () => {
  expect(duetHold(4, 4, 2500)).toBe(300)
  expect(duetHold(4, 5, 1500)).toBe(240)
  expect(duetHold(5, 4, 1500)).toBe(375)
  expect(duetHold(12, 1, 999)).toBe(0)
  expect(duetHold(12, 1, 1010) + duetRowDuration).toBe(1010)
  expect(duetHold(1, 12, Infinity)).toBe(180)
})

it('checks the desktop duet lift against three independently measured character cells', () => {
  for (const name of ['lift6_8', 'lift9_4', 'lift9_6']) {
    const rows = duet.filter(r => r[0] === name)
    expect(rows.length).toBeGreaterThan(30)
    const errors = rows.map(r => Math.abs(-duetLift(+r[10]) - Number(r[7])))
    expect(mean(errors)).toBeLessThan(0.005)
  }
})

it('keeps both active rows together and settles in one move at three landscape transitions', () => {
  expect([-1, 0, 1, 2, 3, 4, 5].map(wideRowDelay)).toEqual([0, 0, 0, 15, 30, 45, 45])
  expect(wideRowCurve[0]).toBe(1)
  expect(wideRowCurve.at(-1)).toBe(0)
  expect(wideRowCurve.every((f, i) => !i || f < wideRowCurve[i - 1])).toBe(true)
  for (const segment of ['previous', 'focus', 'next']) {
    const errors = landscape.filter(r => r[0] === segment).map(r => {
      const t = Math.min(+r[2] / wideRowDuration, 1) * (wideRowCurve.length - 1)
      const i = Math.floor(t)
      const value = wideRowCurve[i] + (t - i) * ((wideRowCurve[i + 1] ?? 0) - wideRowCurve[i])
      return Math.abs(value - Number(r[3]))
    })
    expect(errors).toHaveLength(24)
    expect(mean(errors)).toBeLessThan(0.012)
  }
})

it('leaves a landscape glyph raised after the glow recedes and resets on rewind', () => {
  for (const [from, share] of [[0, 0.2], [0.2, 0.05], [0.25, 0.7], [0.95, 0.05]]) {
    const trace = Array.from({ length: 101 }, (_, i) => wideGlyph(i / 100, from, share, 0))
    expect(trace.every((g, i) => !i || g.offset <= trace[i - 1].offset)).toBe(true)
    expect(trace[0].glow).toBe(0)
    expect(Math.max(...trace.map(g => g.scale))).toBeLessThanOrEqual(1.014)
    expect(wideGlyph(1, from, share, 250)).toEqual({ offset: -0.058, scale: 1, glow: 0 })
    expect(Math.abs(wideGlyph(0, from, share, 0).offset)).toBe(0)
  }
  const errors = landscape.filter(r => r[0] === 'lift').map(r =>
    Math.abs(-wideGlyph(+r[6], 0, 0.2, 0).offset - Number(r[3])))
  expect(errors).toHaveLength(85)
  expect(mean(errors)).toBeLessThan(0.007)
})

it('raises a sustained standalone character gradually instead of clipping its attack', () => {
  const glyph = (phase: number) => wideGlyph(phase, 0, 1, 0)
  expect(Math.abs(glyph(0).offset)).toBe(0)
  expect(-glyph(0.1).offset).toBeLessThan(0.005)
  expect(-glyph(0.35).offset).toBeCloseTo(0.029)
  expect(glyph(0.7).offset).toBe(-0.058)
  expect(glyph(0.62).scale).toBeCloseTo(1.014)
  expect(glyph(0.62).glow).toBeGreaterThan(glyph(0.35).glow)
  expect(glyph(1)).toEqual({ offset: -0.058, scale: 1, glow: 0 })
})

it('catches up a late scroll in real milliseconds without aging a normal decoder block', () => {
  for (const rate of [0.5, 1, 1.25, 2]) {
    expect(missedEntrance(8, 9, rate)).toBe(0)
    expect(missedEntrance(8 + 0.04 * rate, 8, rate)).toBe(0)
    for (const gap of [100, 240, 1600])
      expect(missedEntrance(8 + gap * rate / 1000, 8, rate)).toBeCloseTo(gap)
  }
  expect(missedEntrance(9, 8, 0)).toBe(0)
})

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

it('shares one accepted word time without notifying on a duplicate or a rejected sample', () => {
  const clock = readerClock()
  const first: number[] = [], second: number[] = []
  const leave = clock.subscribe(() => first.push(clock.read(10)))
  const close = clock.subscribe(() => second.push(clock.read(10)))
  clock.sample(10, 10.032, 1)
  clock.sample(10, 10.032, 1)
  clock.sample(10, 10.061, 1)
  expect(first).toEqual([10.032])
  expect(second).toEqual(first)
  // A new output snapshot wins immediately, even before another video frame.
  expect(clock.read(11)).toBe(11)
  expect(clock.read(8)).toBe(8)
  leave()
  clock.reset()
  clock.reset()
  clock.sample(10, 10.08, 2)
  expect(second).toEqual([10.032, 10, 10.08])
  close()
  clock.sample(10, 10.1, 2)
  expect(first).toHaveLength(1)
  expect(second).toHaveLength(3)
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
