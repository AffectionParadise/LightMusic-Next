import { it, expect } from 'vitest'
import { addLyrics, selectedMixDevice, planAutoMix, mixFrame, mixTrace, sameAlbum } from '../../src/core/autoMix'
import { analyzeMix, tempo, wheel, type MixFeatures } from '../../src/core/mixAnalysis'
import { defaults, type Track } from '../../src/shared/model'
import { mixPlan } from '../../src/core/playbackControl'
import { transitionDuration, transitionGains } from '../../src/core/transition'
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
  expect(commandSchema.safeParse({ type: 'mixFile', action: 'trash', model: 3 }).success).toBe(false)
  expect(commandSchema.safeParse({ type: 'mixFile', action: 'trash', model: 1, path: 'x' }).success).toBe(
    false
  )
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
  const fixed = planAutoMix(features(), features(58, -30), { ...p, mixGlide: false })!
  expect(fixed.glide).toBe(false)
  expect(fixed.rate).toBeCloseTo(plan.rate)
  expect(planAutoMix(features(), features(58, -30), { ...p, mixLevel: false })!.gain).toBe(1)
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
it.each([12, 19, 24, 59.9, 120, 185.428594, 240, 480, 900])(
  'schedules audible self-transitions across beat grids and head/tail silence at %f seconds',
  duration => {
    const bins = Math.ceil(duration * 10)
    for (const bpm of [0, 68, 97, 120, 155, 192]) {
      const bars = bpm ? Array.from({ length: Math.ceil(duration * bpm / 240) }, (_, i) => i * 240 / bpm) : []
      const grid = { bpm, stable: !!bpm, confidence: bpm ? 1 : 0, bars }
      for (const [head, end] of [[0, 0], [0.4, 0.7], [1, 1.5], [0, 3]]) {
        const tail = duration - end
        const f = {
          ...features(bpm), duration, head, tail, intro: grid, outro: grid,
          levels: Array.from({ length: bins }, (_, i) => i / 10 < head || i / 10 >= tail ? -80 : -16),
          vocals: Array(bins).fill(0)
        }
        for (const mixStyle of ['balanced', 'natural', 'dj']) {
          const plan = planAutoMix(f, f, { ...p, mode: 101, mixStyle, mixAlbum: true })
          expect(plan, JSON.stringify({ duration, bpm, head, end, mixStyle })).toBeDefined()
          expect(plan!.kind).not.toBe('gapless')
          expect(plan!.exit + plan!.seconds).toBeLessThanOrEqual(duration + 0.04)
          expect(plan!.entry + plan!.seconds * plan!.rate).toBeLessThan(duration)
          expect(plan!.seconds - (plan!.lead || 0)).toBeGreaterThan(0.1)
          if (['beat', 'bars', 'beats'].includes(plan!.kind)) {
            const handover = plan!.exit + (plan!.seconds + (plan!.lead || 0)) / 2
            expect(handover).toBeLessThan(tail)
          }
          expect(mixFrame(plan!, 0.5).out).toBeGreaterThan(0)
          expect(mixFrame(plan!, 0.5).into).toBeGreaterThan(0)
        }
      }
      for (const speed of [0.75, 1, 1.25, 2]) {
        for (const crossfadeSeconds of [1, 3, 5, 12]) {
          const { seconds } = mixPlan({ speed, crossfadeSeconds, adaptiveMix: true, transition: 'crossfade' }, bpm, bpm)
          const overlap = transitionDuration('crossfade', seconds, duration, duration, speed)
          expect(overlap).toBeGreaterThan(0)
          expect(overlap).toBeLessThanOrEqual(crossfadeSeconds)
          expect(overlap * speed).toBeLessThanOrEqual(duration / 2 + 1e-6)
          for (const power of [true, false]) {
            const [out, into] = transitionGains(0.5, power)
            expect(out).toBeCloseTo(into)
            expect(into).toBeGreaterThan(0)
          }
        }
      }
    }
  }
)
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

it('uses DXGI indices as reported and remembers a missing adapter without guessing', () => {
  const first = { id: '00112233445566778899aabb', index: 1, mib: 128, name: 'Integrated' }
  const second = { ...first, index: 3, mib: 8192, id: '112233445566778899aabbcc' }
  const cards = [first, second]
  expect(selectedMixDevice(cards, '')?.index).toBe(3)
  expect(selectedMixDevice(cards, first.id)?.index).toBe(1)
  expect(selectedMixDevice([second], first.id)).toBeUndefined()
  const prefs = { ...defaults }
  update(prefs, { mixAdapter: first.id, mixGpu: false, mixMirror: 'https://example.org/models' })
  update(prefs, { mixAdapter: '0', mixMirror: 'http://host.invalid', mixGpu: 'yes' })
  expect(prefs).toMatchObject({
    mixAdapter: first.id,
    mixGpu: false,
    mixMirror: 'https://example.org/models'
  })
  update(prefs, { mixAdapter: '' })
  expect(prefs.mixAdapter).toBe('')
  expect(commandSchema.safeParse({ type: 'mixModels', action: 'import', path: 'model.onnx' }).success).toBe(
    false
  )
})
it('controls intro trimming and rejects cutoffs within a protected final chorus', () => {
  const a = features()
  const b = features(94)
  b.head = 4
  b.levels.fill(-90, 0, 40)
  expect(planAutoMix(a, b, { ...p, mixSkipIntro: false })!.entry).toBe(0)
  expect(planAutoMix(a, b, { ...p, mixSkipIntro: true })!.entry).toBe(4)
  const rejected = (mixProtect: boolean) => {
    const trace = mixTrace()
    const plan = planAutoMix(a, features(), { ...p, mixProtect }, false,
      [{ kind: 'chorus', start: 49, end: 60 }], undefined, trace)
    if (mixProtect) expect(plan!.exit + plan!.seconds).toBeGreaterThanOrEqual(59.95)
    return trace.rejected.protection ?? 0
  }
  expect(rejected(true)).toBeGreaterThan(rejected(false))
})

it('keeps the outgoing track at full level through a silent pickup', () => {
  const a = features(),
    b = features(94)
  b.head = 4.1
  b.levels.fill(-90, 0, 41)
  a.vocals.fill(1, 560)
  b.vocals.fill(1, 41, 80)
  const plan = planAutoMix(a, b, p)!
  expect(plan.entry).toBe(0)
  expect(plan.seconds).toBeGreaterThan(b.head)
  expect(plan.clash).toBeLessThan(0.31)
  expect(mixFrame(plan, 4 / plan.seconds)).toMatchObject({ out: 1, into: 0 })
  expect(mixFrame(plan, 1).out).toBeCloseTo(0)
})
it('filters credits and malformed lyric duration without erasing separated vocal evidence', () => {
  const a = features()
  a.models = ['MDX-Net']
  a.vocals[25] = 0.9
  const timed = addLyrics(a, [
    { time: 0, text: 'Song - Artist', words: [] },
    { time: 2, text: '作词：歌手', words: [] },
    { time: 6, text: 'Line', endTime: 360, words: [] }
  ])
  expect(timed.vocals[0]).toBe(0)
  expect(timed.vocals[25]).toBe(0.9)
  expect(timed.vocals[31]).toBe(0)
  expect(timed.vocals[61]).toBe(1)
  expect(timed.vocals[120]).toBe(0)
  expect(a.vocals[61]).toBe(0)
})
it('checks actual beat locations and corrects bounded local tempo drift', () => {
  const a = features(),
    b = features()
  a.beatTimes = Array.from({ length: 120 }, (_, i) => i * 0.5)
  b.beatTimes = Array.from({ length: 120 }, (_, i) => i * 0.502 + 0.02)
  const unshifted = planAutoMix(a, b, p)!
  expect(unshifted.kind).toEqual('beat')
  expect(unshifted.rate).toBeCloseTo(1.004, 3)
  expect(unshifted.glide).toBe(false)
  expect(mixFrame(unshifted, 0.5).a).toBe(1)
  expect(mixFrame(unshifted, 0.5).b).toBeCloseTo(unshifted.rate)
  expect(planAutoMix(a, b, { ...p, mixStretch: false })?.rate).toBe(1)
  b.beatTimes = Array.from({ length: 120 }, (_, i) => i * 0.5003 + 0.02)
  const locked = planAutoMix(a, b, p)!
  expect(locked.kind).toBe('beat')
  expect(locked.rate).toBe(1)
  expect(locked.glide).toBe(false)
  b.beatTimes = Array.from({ length: 120 }, (_, i) => i * 0.5 + 0.21)
  expect(planAutoMix(a, b, p)?.kind).toEqual('playOut')
})

it('keeps a sustained last line when conversion only timed its first word', () => {
  const f = features()
  const old = addLyrics(f, [
    { time: 54, text: '持续到尾声的唱句', words: [{ text: '持', startTime: 54, endTime: 54.45 }] }
  ])
  expect(old.vocals[590]).toBe(1)
  const separated = addLyrics({ ...f, models: ['MDX-Net'] }, [
    {
      time: 55,
      text: 'End',
      words: [
        { text: 'd', startTime: 56, endTime: 57 },
        { text: 'E', startTime: 55, endTime: 55.2 }
      ]
    }
  ])
  expect(separated.vocals[565]).toBe(1)
  expect(separated.vocals[581]).toBe(0)
})
it('keeps strong broadband downbeats when bass emphasizes the off beat', () => {
  const flux = Array(3200).fill(0),
    bass = flux.slice()
  for (let i = 0; i < 80; i++) {
    // A 3:1 contrast is already classified as half-time by autocorrelation.
    // Keep the fast pulse clear and place the bass accents on odd beats.
    flux[40 * i + 6] = i % 2 ? 8 : 12
    bass[40 * i + 6] = i % 2 ? 10 : 1
  }
  const result = tempo(flux, bass, 0, 32)
  expect(result.stable).toBe(true)
  expect(result.bpm).toBeCloseTo(150)
  expect(Math.round((result.bars[0] - 0.06) / 0.4) % 2).toBe(0)
})
