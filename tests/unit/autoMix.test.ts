import { it, expect } from 'vitest'
import { addLyrics, planAutoMix, mixFrame, sameAlbum } from '../../src/core/autoMix'
import { analyzeMix, wheel, type MixFeatures } from '../../src/core/mixAnalysis'
import { defaults, type Track } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'
import { vocalSpectrum } from '../../src/services/mixModels'
import { commandSchema } from '../../src/main/commands'

const p = { ...defaults, transition: 'automix', mixMax: 16 }
function features(bpm = 120, level = -16): MixFeatures {
  const grid = { bpm, stable: true, confidence: 1, bars: Array.from({ length: 30 }, (_, i) => i * 2) }
  return {
    duration: 60,
    head: 0,
    tail: 60,
    level,
    levels: Array(600).fill(level),
    vocals: Array(600).fill(0),
    sections: [],
    key: wheel(0, false),
    intro: grid,
    outro: grid,
    models: []
  }
}
it('accepts only bounded options and the fixed models folder command', () => {
  const pref = { ...defaults }
  update(pref, { transition: 'automix', mixStyle: 'dj', mixDeviation: 4, mixMax: 24 })
  expect(pref).toMatchObject({ transition: 'automix', mixStyle: 'dj', mixDeviation: 4, mixMax: 24 })
  update(pref, { transition: 'x', mixStyle: 'bad', mixDeviation: 88, mixMax: -1 })
  expect(pref.mixStyle).toBe('dj')
  expect(pref.mixMax).toBeGreaterThanOrEqual(8)
  expect(pref.mixDeviation).toBeLessThanOrEqual(12)
  expect(commandSchema.safeParse({ type: 'openMixModels' }).success).toBe(true)
  expect(commandSchema.safeParse({ type: 'openMixModels', path: 'x' }).success).toBe(false)
})
it('recognizes fast and slow recordings and rejects silence', () => {
  for (const bpm of [88, 120, 143]) {
    const audio = new Float32Array(22050 * 20)
    for (let j = 0; j < audio.length; j++) {
      const t = j / 22050
      audio[j] = Math.cos(2 * Math.PI * 100 * t) * Math.exp(-((t % (60 / bpm)) * 36))
    }
    const a = analyzeMix(audio, 22050)
    expect(Math.abs(a.outro.bpm - bpm)).toBeLessThan(0.6)
    expect(a.outro.stable).toBe(true)
  }
  const noise = analyzeMix(new Float32Array(22050 * 12), 22050)
  expect(planAutoMix(noise, features(), p)).toBeUndefined()
})
it('respects tempo limits, keeps half-time equivalents, glides to unity and caps gain', () => {
  const plan = planAutoMix(features(), features(58, -30), p)!
  expect(plan.kind).toBe('beat')
  expect(plan.rate).toBeCloseTo(120 / 116)
  expect(plan.glide).toBe(true)
  expect(20 * Math.log10(plan.gain)).toBeCloseTo(6)
  expect(mixFrame(plan, 0).into).toBe(0)
  expect(mixFrame(plan, 1).out).toBeCloseTo(0)
  expect(mixFrame(plan, 1).b).toBeCloseTo(1)
  for (const n of [0.2, 0.5, 0.8]) {
    const frame = mixFrame(plan, n)
    expect(frame.b / frame.a).toBeCloseTo(plan.rate)
  }
  for (const patch of [{ mixStretch: false }, { mixDeviation: 2 }]) {
    expect(planAutoMix(features(), features(116), { ...p, ...patch })!.rate).toEqual(1)
  }
  expect(planAutoMix(features(), features(98), p)!.kind).toBe('playOut')
})
it('protects the album boundary only for the same release with minimal silence', () => {
  const a = { id: 'a', album: 'I', artist: 'Someone' } as Track
  expect(sameAlbum(a, { ...a, id: 'b' })).toBe(true)
  expect(sameAlbum(a, { ...a, id: 'b', artist: 'Other' })).toBe(false)
  expect(sameAlbum(a, a)).toBe(false)
  expect(planAutoMix(features(), features(), p, true)?.kind).toBe('gapless')
  expect(planAutoMix(features(), { ...features(), head: 2 }, p, true)?.kind).not.toBe('gapless')
})
it('distinguishes harmonic instruments from timed vocals and preserves chorus endings', () => {
  const a = features(),
    b = features()
  a.vocals.fill(0.38)
  b.vocals.fill(0.38)
  expect(planAutoMix(a, b, p)?.kind).toBe('beat')
  const sung = addLyrics(a, [{ time: 46, endTime: 60, text: 'lyrics', words: [] }])
  const early = addLyrics(b, [{ time: 0, endTime: 14, text: 'lyrics', words: [] }])
  const plan = planAutoMix(sung, early, p, false, [{ kind: 'chorus', start: 49, end: 60 }])!
  expect(plan.clash).toBeLessThan(1.2)
  expect(plan.exit + plan.seconds).toBeGreaterThanOrEqual(60)
  expect(planAutoMix(sung, early, { ...p, mixVocals: false })!.seconds).toBeGreaterThan(plan.seconds)
})
it('matches the 7680-point window for both MDX stereo planes', () => {
  const data = new Int16Array(7680 * 2)
  for (let i = 0; i < 7680; i++) data[i * 2] = Math.round(10000 * Math.cos((i * 2 * Math.PI * 43) / 7680))
  const run = vocalSpectrum()
  const { re, im } = run(data, 3840, 0, 1 / 10000)
  expect(re[43]).toBeCloseTo(1920, 0)
  expect(im[43]).toBeCloseTo(0, 0)
  expect(run(data, 3840, 1, 1).re[43]).toBe(0)
})

it('uses filter, echo and ending candidates only where they fit the recording', () => {
  const a = features(),
    b = features()
  const prefs = { ...p, mixStyle: 'dj' }
  b.key = (a.key + 6) % 24
  expect(planAutoMix(a, b, prefs, false, [], 'beat')?.kind).toBe('bars')
  a.outro = { ...a.outro, bars: [0, 2, 4, 6, 8, 10, 12, 59] }
  b.key = a.key
  expect(planAutoMix(a, b, prefs)?.kind).toBe('beats')
  expect(planAutoMix(a, b, { ...prefs, mixBass: false })?.kind).toBe('playOut')
  a.tail = 58
  const different = features(96)
  expect(planAutoMix(a, different, prefs)?.kind).toBe('reverb')
  expect(planAutoMix(a, different, { ...prefs, mixTail: false })?.kind).toBe('playOut')
  // A lyric cue beyond the low-energy tail prevents an early cut.
  a.vocals.fill(1, 580)
  expect(planAutoMix(a, different, prefs)?.kind).toBe('crossfade')
})
