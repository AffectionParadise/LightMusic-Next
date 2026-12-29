import { expect, it } from 'vitest'
import { defaults } from '../../src/shared/model'
import { restorePreferences } from '../../src/main/preferences/preferences'
import { commandSchema } from '../../src/main/commands'
import { calibrationKey } from '../../src/core/normalLyricTiming'
import { applyCalibration, validLyricCalibration } from '../../src/shared/normalLyricTiming'
import { attachOutputTiming, outputTiming, playbackTiming } from '../../src/renderer/src/audio/outputTiming'
import { readerClock } from '../../src/renderer/src/features/lyrics/readerClock'

function device() {
  return {
    currentTime: 1, sampleRate: 48_000, state: 'running',
    getOutputTimestamp: () => ({ contextTime: 0.93, performanceTime: 990 })
  } as AudioContext
}

it('keeps compressor lookahead on both routes without using a silent browser sink for WASAPI', () => {
  const ctx = device()
  const delay = outputTiming(ctx)
  expect(delay(false, 1000)).toBeCloseTo(0.072)
  expect(delay(false, 1005)).toBeCloseTo(0.072)
  expect(delay(true, 1000)).toBeCloseTo(0.012)
  expect(outputTiming({ ...ctx, sampleRate: 44100 })(true, 1000)).toBeCloseTo(528 / 44100, 6)
  const old = attachOutputTiming(ctx, () => 0.05, () => false)
  const recent = attachOutputTiming(ctx, () => 0.02, () => true)
  old()
  expect(playbackTiming()?.graph()).toBe(0.02)
  expect(playbackTiming()?.latency()).toBeCloseTo(0.012)
  recent()
  expect(playbackTiming()).toBeUndefined()
})

it('rejects empty, stale and impossible output samples and reacquires the clock after sleep', () => {
  const ctx = { ...device() }
  const delay = outputTiming(ctx)
  expect(delay(false, 1000)).toBeCloseTo(0.072)
  ctx.currentTime = 50
  expect(delay(false, 50_000)).toBeCloseTo(0.012)
  for (const value of [{}, { contextTime: 100, performanceTime: 50_010 },
    { contextTime: 1, performanceTime: 50_010 }, { contextTime: NaN, performanceTime: 50_010 }]) {
    ctx.currentTime += 0.01
    ctx.getOutputTimestamp = () => value
    expect(delay(false, 50_010)).toBeCloseTo(0.012)
  }
  ctx.currentTime = 51
  ctx.getOutputTimestamp = () => ({ contextTime: 50.96, performanceTime: 51_000 })
  expect(delay(false, 51_000)).toBeCloseTo(0.052)
})

it('applies the delay once at playback speed, without drifting or going behind a seek', () => {
  const clock = readerClock()
  for (const rate of [0.75, 1, 1.25, 2]) {
    clock.reset()
    for (let n = 1; n < 36000; n++) clock.sample(n / 10, n / 10 + 0.01, rate, 0.07)
    expect(clock.read(3599.9)).toBeCloseTo(3599.91 - 0.07 * rate, 6)
    clock.reset(12)
    clock.sample(12, 12.012, rate, 0.07)
    expect(clock.read(12)).toBe(12)
    clock.sample(12.2, 12.22, rate, 0.07)
    expect(clock.read(12.2)).toBeCloseTo(12.22 - 0.07 * rate)
    clock.reset()
    expect(clock.read(4)).toBe(4)
  }
})

it('commits the seek floor before a delayed playback snapshot arrives', () => {
  const clock = readerClock()
  clock.commit(100)
  clock.sample(100, 100.02, 1, 0.07)
  clock.reset(10, true)
  expect(clock.read()).toBe(10)
  clock.sample(10, 10.01, 1, 0.07)
  expect(clock.read()).toBeGreaterThanOrEqual(10)
})

it('updates the following reader between decoded blocks even during the closing animation', () => {
  const clock = readerClock()
  clock.commit(1)
  clock.sample(1, 1.02, 1, 0.07)
  const seen: number[] = []
  const release = clock.subscribe(() => seen.push(clock.read()))
  clock.commit(1.01)
  expect(seen).toEqual([])
  clock.commit(1.04)
  expect(seen).toEqual([clock.read(1.04)])
  clock.reset(41)
  clock.commit(41)
  expect(clock.read()).toBe(41)
  release()
})

it('isolates corrections by track and source timing but keeps a correction when readings arrive', () => {
  const row = { time: 4, text: '甲', words: [{ startTime: 4, endTime: 4.2, text: '甲' }] }
  const key = calibrationKey('track', [row])
  expect(key).toMatch(/^[a-f0-9]{8}-[a-f0-9]{8}$/)
  expect(calibrationKey('other', [row])).not.toBe(key)
  expect(calibrationKey('track', [{ ...row, sub: 'translated', roman: 'a' }])).toBe(key)
  expect(calibrationKey('track', [{ ...row, words: [{ ...row.words[0], endTime: 4.25 }] }])).not.toBe(key)
  expect(calibrationKey('track', [{ ...row, time: -1 }])).toBe('')
  expect(calibrationKey(undefined, [row])).toBe('')
  const saved = { [key]: -70 }
  const prefs = structuredClone(defaults)
  restorePreferences(prefs, { normalLyricOffsets: saved })
  expect(prefs.normalLyricOffsets).toEqual(saved)
  expect(prefs.offset).toBe(0)
  expect(applyCalibration(saved, { [key]: 0 })).toEqual({})
  expect(saved[key]).toBe(-70)
  const valid = (v: unknown) => commandSchema.safeParse({ type: 'settings', patch: { normalLyricOffsets: v } }).success
  expect(valid(saved)).toBe(true)
  for (const item of [undefined, 0, 60001, -60001, 0.5, NaN, '99']) {
    const data = { [key]: item }
    expect(valid(data)).toBe(false)
    restorePreferences(prefs, { normalLyricOffsets: data })
    expect(prefs.normalLyricOffsets).toEqual(saved)
  }
  expect(valid({ constructor: 50 })).toBe(false)
  const huge = Object.fromEntries(Array.from({ length: 257 }, (_, i) => [calibrationKey('track' + i, [row]), i + 1]))
  expect(validLyricCalibration(huge)).toBe(false)
  const limited = applyCalibration({}, huge)
  expect(Object.keys(limited)).toHaveLength(256)
  expect(valid(limited)).toBe(true)
})

it('holds a painted syllable across output delay and rate changes, then rejoins without drift', () => {
  for (const [first, rate, latency, next, newRate, newLatency] of [
    [10.04, 1, 0.07, 10.05, 2, 0.07],
    [10.04, 1, 0.012, 10.05, 1, 0.072],
    [10.1, 2, 0.012, 10.11, 0.75, 0.012]
  ]) {
    const clock = readerClock()
    clock.commit(10)
    clock.sample(10, first, rate, latency)
    const painted = clock.read()
    clock.commit(10.01)
    clock.sample(10.01, next, newRate, newLatency)
    expect(clock.read()).toBeCloseTo(painted)
    clock.commit(10.25)
    clock.sample(10.25, 10.26, newRate, newLatency)
    expect(clock.read()).toBeCloseTo(10.26 - newRate * newLatency)
    clock.reset(3)
    clock.commit(3)
    clock.sample(3, 3.01, newRate, newLatency)
    expect(clock.read()).toBeCloseTo(Math.max(3, 3.01 - newRate * newLatency))
  }
})

it('accepts a new device delay even while the same decoded block is held', () => {
  const clock = readerClock()
  clock.sample(8, 8.04, 1, 0.06)
  clock.sample(8, 8.04, 1, 0.03)
  expect(clock.read(8)).toBeCloseTo(8.01)
  clock.sample(8, 8.04, 1, 0.09)
  expect(clock.read(8)).toBeCloseTo(8.01)
  clock.reset(2)
  expect(clock.read(2)).toBe(2)
})

it('does not undo a line already painted by an intervening playback snapshot at 1.5x', () => {
  const clock = readerClock()
  clock.commit(2.130807)
  clock.sample(2.130807, 2.246, 1.5, 0.075432)
  clock.commit(2.253372)
  const painted = clock.read()
  expect(painted).toBeGreaterThan(2.14)
  // 迟到的解码块超出 55 毫秒采信上限，此时只更新输出补偿。
  clock.sample(2.253372, 2.35, 1.5, 0.07569)
  expect(clock.read()).toBe(painted)
  clock.commit(2.413279)
  clock.sample(2.413279, 2.43, 1.5, 0.07517)
  expect(clock.read()).toBeCloseTo(2.43 - 1.5 * 0.07517)
})
