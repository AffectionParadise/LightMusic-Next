import { expect, it } from 'vitest'
import {
  deckClock,
  mixAutomation,
  phaseCorrection,
  mixPreroll,
  releaseGain
} from '../../src/renderer/src/audio/mixAutomation'
import { mixFrame, mixTrace, planAutoMix, type MixDecision } from '../../src/core/autoMix'
import { defaults } from '../../src/shared/model'
import type { MixFeatures } from '../../src/core/mixAnalysis'

it('limits native-speed pre-roll and releases equal dB offsets symmetrically', () => {
  expect(mixPreroll(1, 0.01, 3)).toBeCloseTo(0.011)
  expect(mixPreroll(1, 0.12, 3)).toBe(0.013)
  expect(mixPreroll(1.02, 0.12, 1.87)).toBe(0.026)
  expect(mixPreroll(1.02, 0.12, 0.25)).toBeCloseTo(0.0075)
  const gain = 10 ** (6 / 20)
  expect(releaseGain(gain, 0)).toBe(gain)
  expect(releaseGain(gain, 1)).toBe(1)
  expect(20 * Math.log10(releaseGain(gain, 0.5))).toBeCloseTo(3)
  for (let j = 0; j < 100; j++) {
    const a = releaseGain(gain, j / 100),
      b = releaseGain(gain, (j + 1) / 100)
    expect(a * releaseGain(1 / gain, j / 100)).toBeCloseTo(1)
    expect(20 * Math.log10(a / b)).toBeLessThanOrEqual(9.5 / 100)
  }
})

function sample(): MixFeatures {
  const grid = { bpm: 120, confidence: 1, bars: Array.from({ length: 24 }, (_, i) => i * 2), stable: true }
  return {
    duration: 48,
    head: 0,
    tail: 48,
    level: -15,
    levels: Array(480).fill(-15),
    vocals: Array(480).fill(0),
    sections: [],
    key: 0,
    intro: grid,
    outro: grid,
    models: []
  }
}

it('recovers level gradually when a quiet outro meets a louder recording', () => {
  const a = sample(),
    b = sample()
  a.levels.fill(-27, 180)
  const prefs = { ...defaults, mixMax: 8, mixStyle: 'dj', mixLevel: true }
  const plan = planAutoMix(a, b, prefs)!
  expect(plan.recoverDb).toBeGreaterThan(0)
  expect(plan.gain).toBeLessThanOrEqual(1)
  expect(mixFrame(plan, 1).into).toBeCloseTo(plan.gain, 6)
  const base = { ...plan, gain: 1, recoverDb: 0 }
  let prior = -6
  for (let j = 1; j <= 100; j++) {
    const gain = 20 * Math.log10(mixFrame(plan, j / 100).into / mixFrame(base, j / 100).into)
    expect(gain).toBeGreaterThanOrEqual(prior - 1e-6)
    expect(gain - prior).toBeLessThanOrEqual(plan.seconds / 100 + 1e-6)
    prior = gain
  }
  const bypass = planAutoMix(a, b, { ...prefs, mixLevel: false })!
  expect(bypass.gain).toBe(1)
  expect(bypass.recoverDb).toBeUndefined()
  expect(planAutoMix(sample(), sample(), prefs)!.recoverDb).toBeUndefined()
})

it('bounds trace and mask data, bypasses processing when disabled and accounts for each candidate', () => {
  const trace = mixTrace()
  const a = sample(),
    b = sample()
  a.vocalMask = { start: 0, rows: Array(480).fill('1234abcd') }
  const plan = planAutoMix(a, b, { ...defaults, mixStems: true }, false, [], undefined, trace)!
  expect(plan.stems?.[0]).toContain('1234abcd')
  expect(plan.stems?.[1]).toContain('--------')
  expect(plan.stems?.[0].length).toBe(9 * (Math.ceil(plan.seconds * 10) + 1))
  expect(trace.top[0].kind).toBe(plan.kind)
  expect(trace.top.length).toBeLessThanOrEqual(3)
  expect(trace.tried).toBeGreaterThan(trace.top.length)
  expect(planAutoMix(a, b, { ...defaults, mixStems: false })?.stems).toBeUndefined()
  expect(planAutoMix(a, b, { ...defaults, mixStems: true, mixVocals: false })?.stems?.[0]).not.toContain(
    '1234abcd'
  )
  b.vocals.fill(1)
  a.vocals.fill(1)
  const clash = mixTrace()
  planAutoMix(a, b, defaults, false, [], undefined, clash)
  expect(clash.rejected.voices).toBeGreaterThan(0)
})

it('reduces staircase error while following speed changes, freezes and seeks', () => {
  const fit = deckClock()
  let t = 0,
    truth = 0,
    v = 1,
    naive = 0,
    error = 0
  for (let i = 0; i < 200; i++) {
    t += 0.016
    truth += 0.016 * v
    const raw = Math.round(truth / 0.021) * 0.021
    naive += Math.abs(truth - raw)
    error += Math.abs(fit(t, raw, v) - truth)
    if (i === 90) v = 1.05
  }
  expect(error).toBeLessThan(naive * 0.55)
  expect(fit(t + 0.016, 1, 1)).toBe(1)
  expect(fit(t + 0.7, 1, 1)).toBe(1)
})

it('rejects one-sided fits when an otherwise regular grid starts doubling its density', () => {
  const a = sample(),
    b = sample()
  a.beatTimes = Array.from({ length: 96 }, (_, i) => i * 0.5)
  b.beatTimes = a.beatTimes.slice()
  a.outro.bpm = 120.01
  const prefs = { ...defaults, mixStyle: 'dj', mixMax: 8 }
  const original = planAutoMix(a, b, prefs)!
  expect(original.kind).toBe('beat')
  a.beatTimes = a.beatTimes.flatMap((t) => (t >= 46 ? [t, t + 0.25] : [t]))
  const fixed = planAutoMix(a, b, prefs)!
  expect(fixed.exit + fixed.seconds).toBeLessThanOrEqual(46.1)
})

it('ignores sub-frame jitter, limits corrections and returns to the planned tempo', () => {
  expect(Math.abs(phaseCorrection(0.005, 1))).toBe(0)
  expect(Math.abs(phaseCorrection(0.012, 1, true))).toBe(0)
  expect(phaseCorrection(-0.05, 1, true)).toBeCloseTo(0.034)
  expect(phaseCorrection(-0.21, 2)).toBeCloseTo(0.034)
  expect(phaseCorrection(0.03, 2)).toBeCloseTo(-0.03)
  expect(phaseCorrection(0.03, 0.25)).toBeCloseTo(-0.015)
  expect(Math.abs(phaseCorrection(-0.21, 0))).toBe(0)
})

it('schedules both stem clocks with finite values, replaces stale ramps and cancels every lane', () => {
  const plan = planAutoMix(sample(), sample(), defaults) as MixDecision
  const lanes = Array.from({ length: 7 }, () => {
    const ramps: number[][] = []
    const holds: number[] = []
    const put = (value: number, time: number) => {
      if (!Number.isFinite(value)) throw Error('invalid ramp')
      ramps.push([value, time])
    }
    return {
      ramps,
      holds,
      setValueAtTime: put,
      linearRampToValueAtTime: put,
      cancelAndHoldAtTime: (time: number) => holds.push(time)
    }
  })
  const automation = mixAutomation(plan, lanes as unknown as AudioParam[], false, true, true)
  automation.schedule(1, 0, 1)
  expect(lanes[0].ramps.at(-1)?.[1]).toBeCloseTo(1.32)
  expect(lanes[5].ramps).toEqual(lanes[6].ramps)
  automation.schedule(1.01, 0.01, 1)
  expect(lanes[0].holds).toHaveLength(1)
  automation.schedule(1.02, 0.07, 1)
  automation.hold(1.05)
  for (const l of lanes) expect(l.holds).toEqual([1, 1.02, 1.05])
})
