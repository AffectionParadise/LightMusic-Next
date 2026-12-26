import { expect, it } from 'vitest'
import { mixFallbackOffset, quietOutro, repeatFadeOffset } from '../../src/core/repeatFade'
import { defaults } from '../../src/shared/model'

const rate = 12000
const ending = (seconds: number, level = 10) => {
  const pcm = new Int16Array(30 * 2 * rate).fill(8000)
  pcm.fill(level, (30 - seconds) * 2 * rate)
  return pcm
}

it('keeps a safety margin and ignores short codec padding, quiet recordings and final accents', () => {
  expect(quietOutro(ending(3), rate)).toBeCloseTo(2.8)
  expect(quietOutro(ending(0.5), rate)).toBe(0)
  expect(quietOutro(ending(9), rate)).toBe(6)
  expect(quietOutro(ending(4, 440), rate)).toBe(0)
  expect(quietOutro(ending(4).fill(100), rate)).toBe(0)
  expect(quietOutro(ending(4).fill(0), rate)).toBe(0)
  for (const channel of [0, 1]) {
    const pcm = ending(4)
    for (let i = pcm.length - rate + channel; i < pcm.length; i += 2) pcm[i] = 6000
    expect(quietOutro(pcm, rate)).toBe(0)
  }
})

it('bounds the backup ramp by the last audible AutoMix bin and ignores incomplete or uniformly quiet scans', () => {
  const levels = Array(300).fill(-14).fill(-72, 270)
  const scan = { levels, duration: 30, tail: 27 }
  expect(mixFallbackOffset(scan)).toBeCloseTo(2.8)
  expect(mixFallbackOffset({ ...scan, tail: 29.1 })).toBeCloseTo(0.9)
  expect(mixFallbackOffset({ ...scan, duration: 40 })).toBe(0)
  levels[296] = -22
  expect(mixFallbackOffset(scan)).toBe(0)
  levels.fill(-55)
  expect(mixFallbackOffset(scan)).toBe(0)
})

it('only brings forward the current repeat and never overlaps beyond the halfway point', () => {
  const prefs = { ...defaults, mode: 101, transition: 'crossfade' as const, crossfadeSeconds: 5 }
  const s = { prefs, session: 5, current: 'a', nextKey: 'a', duration: 185.428,
    repeatFade: { session: 5, key: 'a', duration: 185.469, offset: 2.8 } }
  expect(repeatFadeOffset(s)).toBe(2.8)
  for (const change of [{ session: 6 }, { nextKey: 'b' }, { current: 'b' }, { duration: 157 },
    { prefs: { ...prefs, mode: 102 } }, { prefs: { ...prefs, speed: 1.1 } },
    { prefs: { ...prefs, transition: 'automix' as const } }])
    expect(repeatFadeOffset({ ...s, ...change })).toBe(0)
  expect(repeatFadeOffset({ ...s, duration: 12, repeatFade: { ...s.repeatFade, duration: 12 } })).toBe(1)
})
