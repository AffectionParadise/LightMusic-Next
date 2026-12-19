import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { measurePeaks } from '../audio/viper-reference/true-peak.mjs'
import { expect, it } from 'vitest'
import { defaults } from '../../src/shared/model'
import { resetTrackEffects } from '../../src/shared/effects'
import { viperDefaults, viperProfiles, type ViperSettings } from '../../src/shared/viper'
import { restorePreferences, update } from '../../src/main/preferences/preferences'
import { viperPlan } from '../../src/renderer/src/audio/viper'

const source = readFileSync('src/renderer/src/audio/signal.js', 'utf8')
type Config = Partial<ViperSettings> & { mono?: boolean; reverb?: number; echo?: number }
type Processor = {
  port: { onmessage: (message: { data: Record<string, unknown> }) => void }
  process: (input: Float32Array[][], output: Float32Array[][]) => boolean
}
const neutral = {
  ...viperDefaults,
  mono: false,
  viperEnabled: true,
  // Keep the original voicing tests independent of reference calibration.
  viperReference: false,
  viperBass: 0,
  viperClarity: 0,
  viperTrim: 0
}
function stage(rate = 48000, lookahead = false) {
  let Processor!: new (options: { processorOptions: { lookahead: boolean } }) => Processor
  runInNewContext(source, {
    sampleRate: rate,
    AudioWorkletProcessor: class {
      port = {}
    },
    registerProcessor: (key: string, type: typeof Processor) => {
      if (key === 'light-signal') Processor = type
    }
  })
  const fx = new Processor({ processorOptions: { lookahead } })
  const configure = (patch: Config, reset = true, limiter = false) => {
    const viper = viperPlan({ ...neutral, ...patch }, rate)
    fx.port.onmessage({ data: { viper, reset, limiter } })
  }
  const render = (left: Float32Array, right = left) => {
    const a = new Float32Array(left.length),
      b = new Float32Array(left.length)
    for (let i = 0; i < left.length; i += 128) {
      fx.process(
        [[left.subarray(i, i + 128), right.subarray(i, i + 128)]],
        [[a.subarray(i, i + 128), b.subarray(i, i + 128)]]
      )
    }
    return [a, b]
  }
  const correct = (key: string, coefficients?: number[]) => {
    fx.port.onmessage({ data: { type: 'ddc', plan: coefficients ? { key, coefficients, gain: 1 } : null } })
  }
  return { configure, render, correct }
}
function sine(rate: number, hz: number, amplitude = 0.08) {
  return Float32Array.from(
    { length: rate / 5 },
    (_, i) => amplitude * Math.sin((i * 2 * Math.PI * hz) / rate)
  )
}
// Measure only settled samples. All test tones contain whole cycles in 100 ms.
function amplitude(x: Float32Array, rate: number, hz: number) {
  let a = 0,
    b = 0
  for (let i = x.length / 2; i < x.length; i++) {
    a += x[i] * Math.cos((2 * Math.PI * i * hz) / rate)
    b += x[i] * Math.sin((2 * Math.PI * i * hz) / rate)
  }
  return (4 * Math.hypot(a, b)) / x.length
}

it.each([44100, 48000, 96000, 192000])('matches the differential path and dry reference at %i Hz', (rate) => {
  const { configure, render } = stage(rate)
  const hit = new Float32Array(Math.ceil(rate * 0.1))
  hit[0] = 0.4
  const spatial = { viperReference: true, viperDelay: 10, viperSurround: 50 }
  configure(spatial)
  const [l, r] = render(hit)
  expect(l[0]).toBeCloseTo(0.4, 5)
  expect(r[0]).toBeCloseTo(0, 5)
  expect(r[rate / 100]).toBeCloseTo(0.4, 5)
  configure({ ...spatial, mono: true })
  expect(render(hit)[1][0]).toBeCloseTo(0.4, 5)
  configure({ viperReference: true, viperVerb: true, viperDry: 50, viperReverbWet: 0 })
  expect(render(hit)[0][0]).toBeCloseTo(0.4, 5)
  for (const viperRoom of ['near', 'studio', 'stage', 'hall', 'cinema']) {
    configure({ viperReference: true, viperRoom })
    const [left, right] = render(hit, new Float32Array(hit.length))
    expect(left.slice(rate / 200).some((x) => Math.abs(x) > 0.001)).toBe(true)
    expect(right.every((x) => Math.abs(x) < 1e-6)).toBe(true)
  }
})

it('fills a live 29 ms right delay without dropping the channel or stepping at the first read', () => {
  const { configure, render } = stage()
  configure({}, true)
  const wave = Float32Array.from({ length: 4800 }, (_, i) => 0.24 * Math.cos(2 * Math.PI * 90 * i / 48000))
  configure({ viperReference: true, viperSurround: 50, viperDelay: 29 }, false)
  const [, right] = render(wave)
  for (let i = 0; i < 1392; i++) expect(right[i]).toBeCloseTo(wave[i], 6)
  expect(right[2400]).toBeCloseTo(wave[2400 - 1392], 6)
  const step = right.reduce((max, x, i) => Math.max(max, Math.abs(x - right[i ? i - 1 : 0])), 0)
  expect(step).toBeLessThan(0.005)
})

it('keeps the reference extension subtle and the measured low contour distinct from legacy tuning', () => {
  const { configure, render } = stage()
  const x = sine(48000, 5200, 0.24)
  configure({ viperReference: true, viperExciter: 100 })
  const [out] = render(x)
  // The 48 kHz reference has 0.826% THD here. The fifth harmonic lies beyond Nyquist.
  const thd = Math.hypot(...[2, 3, 4].map((k) => amplitude(out, 48000, 5200 * k))) / amplitude(out, 48000, 5200)
  expect(Math.abs(thd - 0.00826)).toBeLessThan(0.0005)
  const bass = sine(48000, 30, 0.025)
  const model = { viperDynamic: 40, viperMonitor: 'model8' }
  configure({ ...model, viperReference: true })
  const calibrated = amplitude(render(bass)[0], 48000, 30) / 0.025
  expect(calibrated).toBeGreaterThan(3.5)
  expect(calibrated).toBeLessThan(6.6)
  configure({ ...model, viperReference: false }, false)
  expect(amplitude(render(bass)[0], 48000, 30) / 0.025).toBeLessThan(2)
})

it.each([44100, 48000, 88200, 96000, 192000])('aligns the measured direct peaks at %i Hz', (rate) => {
  const { configure, render } = stage(rate, true)
  const hit = new Float32Array(Math.ceil((rate * 0.11) / 128) * 128)
  hit[0] = 0.4
  const right = new Float32Array(hit.length)
  for (const [patch, frames] of [
    [{}, 255],
    [{ viperRoom: 'near' }, 3967],
    [{ viperRoom: 'studio' }, 4862],
    [{ viperRoom: 'stage' }, 3839],
    [{ viperRoom: 'hall' }, 3839],
    [{ viperRoom: 'cinema' }, 3839],
    [{ viperEq: true, viperRoom: 'studio' }, 5118],
    [{ viperEq: true, viperBass: 6, viperBassMode: 'pure', viperRoom: 'hall' }, 5150],
    [{ viperRoom: 'studio', mono: true }, 255],
    [{ viperRoom: 'studio', viperSpeaker: true }, 255]
  ] as [Config, number][]) {
    configure({ ...patch, viperReference: true, viperLatency: true })
    const [x] = render(hit, right)
    const peak = x.reduce((p, v, i) => (Math.abs(v) > Math.abs(x[p]) ? i : p), 0)
    // The speaker high-pass changes the impulse shape. Its first nonzero
    // sample shows whether the disabled headphone delay leaked through.
    const frame = patch.viperSpeaker ? x.findIndex((v) => v !== 0) : peak
    expect(frame, JSON.stringify(patch)).toBe(Math.round((frames * rate) / 48000))
  }
  configure({ viperReference: true, viperRoom: 'hall', viperLatency: false })
  expect(render(hit, right)[0].findIndex((x) => x !== 0)).toBe(128)
  const near = { ...neutral, viperReference: true, viperRoom: 'near', viperLatency: false } as const
  configure(near)
  const [y] = render(hit, right)
  const lead = Math.round((128 * rate) / 48000)
  expect(viperPlan(near, rate)?.padding).toBe(lead)
  expect(y.indexOf(y.reduce((a, b) => Math.max(a, b)))).toBe(128 + lead)
})

it('reconstructs the measured lead without moving the main peak or leaking into the other ear', () => {
  const { configure, render } = stage(48000, true)
  const hit = new Float32Array(12288)
  hit[4096] = 0.75
  for (const [viperRoom, peak, pre] of [
    ['near', 3967, 0.0988],
    ['studio', 4862, 0.00103],
    ['stage', 3839, 0],
    ['hall', 3839, 0],
    ['cinema', 3839, 0]
  ] as const) {
    configure({ viperReference: true, viperRoom, viperLatency: true })
    const [x, other] = render(hit, new Float32Array(hit.length))
    expect(other.every((v) => !v)).toBe(true)
    expect(x.findIndex((v) => Math.abs(v) > 1 / 32768)).toBe(4096 + 3839)
    const energy = (end: number) => x.subarray(4096, end).reduce((s, t) => s + t * t, 0)
    expect(energy(4096 + peak) / energy(x.length)).toBeCloseTo(pre, 3)
  }
})

it.each([44100, 48000, 96000])('keeps delayed headphone reflections smooth on live activation at %i Hz', (rate) => {
  const { configure, render } = stage(rate, true)
  // Start at a crest. At 48 kHz the first large Studio reflection
  // repeats a cold start step 1729 samples after activation.
  const tone = Float32Array.from({ length: 128 * 140 }, (_, i) =>
    0.13 * Math.cos((2 * Math.PI * i * Math.round(90 * 128 * 140 / rate)) / (128 * 140))
  )
  configure({ viperReference: true, viperRoom: 'off' })
  render(tone)
  for (const room of ['studio','near','cinema','hall','stage','off'] as const) {
    configure({ viperReference: true, viperRoom: room, viperLatency: true }, false)
    const [l, r] = render(tone)
    for (const channel of [l, r]) {
      let step = 0
      for (let i = 1; i < channel.length; i++) {
        step = Math.max(step, Math.abs(channel[i] - channel[i - 1]))
      }
      expect(step, room).toBeLessThan(0.004)
    }
  }
})

it('keeps the live headphone output warm across fast reversals and clears both histories on reset', () => {
  const { configure, render } = stage(48000, true)
  const tone = Float32Array.from({ length: 8192 }, (_, i) => 0.1 * Math.sin((Math.PI * i) / 128))
  const config = { viperReference: true, viperRoom: 'studio', viperLatency: true }
  configure({ viperReference: true })
  render(tone)
  for (const viperRoom of ['studio', 'off', 'near', 'cinema', 'studio']) {
    configure({ ...config, viperRoom }, false)
    const [l, r] = render(tone.subarray(0, 768))
    expect(l.every(Number.isFinite) && r.every(Number.isFinite)).toBe(true)
    for (let i = 0; i < l.length; i += 128) {
      expect(l.subarray(i, i + 128).some((v) => Math.abs(v) > 1e-4)).toBe(true)
    }
  }
  configure(config)
  expect(render(new Float32Array(12288)).every((ch) => ch.every((v) => v === 0))).toBe(true)
})

it('uses the measured wet arrivals, maintains a long tail and clears it on seek', () => {
  const { configure, render } = stage()
  const room = {
    viperReference: true, viperVerb: true, viperDry: 0, viperReverbWet: 100,
    viperRoomWidth: 10, viperArea: 10, viperDamping: 30
  }
  configure(room)
  const x = new Float32Array(48000 * 2)
  x[0] = 0.4
  const [a, b] = render(x, new Float32Array(x.length))
  expect(a.findIndex((v) => Math.abs(v) > 1e-6)).toBe(1116)
  expect(b.findIndex((v) => Math.abs(v) > 1e-6)).toBe(1139)
  expect(a.slice(-4800).some((v) => Math.abs(v) > 0.0001)).toBe(true)
  configure(room)
  expect(render(new Float32Array(8192)).every((c) => c.every((v) => v === 0))).toBe(true)
})

it('keeps the original panel tube setting transparent and leaves stronger coloration available', () => {
  const { configure, render } = stage()
  const x = sine(48000, 1000, 0.32)
  const delta = (viperTube: number) => {
    configure({ viperReference: true, viperTube })
    return render(x)[0].reduce((max, v, i) => Math.max(max, Math.abs(v - x[i])), 0)
  }
  expect(delta(50)).toBeLessThan(0.0002)
  expect(delta(95)).toBeGreaterThan(0.001)
})

it('reserves more headroom for a longer stacked tail and respects stricter peak limits', () => {
  const { configure, render } = stage(48000, true)
  const patch = {
    viperReference: true, viperVerb: true, viperArea: 10, viperReverbWet: 100,
    viperDry: 100, viperTrim: 6, reverb: 30, echo: 0.4
  }
  const plan = (options: Config) => viperPlan({ ...neutral, ...patch, ...options }, 48000)!
  expect(plan({}).trim).toBeLessThan(plan({ viperArea: 1 }).trim)
  expect(plan({ reverb: 0, echo: 0 }).trim).toBeCloseTo(10 ** (6 / 20))
  expect(plan({ viperReverbWet: 0 }).ceiling).toBe(1)
  expect(plan({ reverb: 0, echo: 0 }).ceiling).toBeCloseTo(10 ** (-0.5 / 20))
  expect(plan({ reverb: 0, echo: 0, viperCeiling: -6 }).ceiling).toBeCloseTo(10 ** (-6 / 20))
  for (const viperCeiling of [0, -6]) {
    configure({ ...patch, viperCeiling })
    const [x] = render(sine(48000, 100, 1.8))
    const peaks = measurePeaks([x])
    const limit = 10 ** (Math.min(-1.5, viperCeiling) / 20)
    expect(peaks.sample).toBeLessThanOrEqual(limit)
    expect(Math.max(peaks.itu4, peaks.sinc16)).toBeCloseTo(limit, 5)
  }
})

it('crossfades entire DDC banks, separates ear histories and flushes old responses on seek', () => {
  const { configure, render, correct } = stage()
  const one = new Float32Array(1024).fill(0.2),
    silent = new Float32Array(1024)
  configure({})
  correct('first', [0.5, 0, 0, 0, 0])
  const [a, b] = render(one, silent)
  expect(a[0]).toBeCloseTo(0.2, 4)
  expect(a[1023]).toBeCloseTo(0.1, 5)
  expect(b.every((x) => x === 0)).toBe(true)
  correct('second', [0.1, 0, 0, -0.9, 0])
  render(one.subarray(0, 128))
  correct('third', [0.3, 0, 0, -0.5, 0])
  render(one)
  const [left, right] = render(one, silent)
  expect(left[1023]).toBeCloseTo(0.12, 5)
  expect(right[1023]).toBeCloseTo(0, 5)
  configure({})
  expect(render(silent)[0].every((x) => x === 0)).toBe(true)
  correct('off')
  expect(render(one)[0][1023]).toBe(one[1023])
})

it('migrates saved ViPER settings only once and leaves a live toggle alone', () => {
  const old = { ...defaults }
  restorePreferences(old, { viperEnabled: true, viperVerb: true, viperDry: 82 })
  expect(old).toMatchObject({ viperReference: false, viperDry: 82 })
  const idle = { ...defaults }
  restorePreferences(idle, { viperEnabled: false, viperDry: 90 })
  expect(idle).toMatchObject({ viperReference: true, viperDry: 45 })
  restorePreferences(idle, { ...idle })
  update(idle, { viperEnabled: true })
  expect(idle).toMatchObject({ viperReference: true, viperDry: 45 })
})

it('uses maximum gain as a cap and avoids chasing very quiet passages', () => {
  const { configure, render } = stage()
  const low = new Float32Array(48000).fill(0.01)
  let last = 0
  for (const viperMaxGain of [1, 2, 4, 6, 10]) {
    configure({ viperReference: true, viperAgc: 100, viperMaxGain })
    const peak = render(low)[0].at(-1)!
    if (viperMaxGain <= 4) expect(peak).toBeGreaterThan(last)
    else expect(peak).toBeCloseTo(last, 5)
    expect(peak).toBeLessThanOrEqual(0.01 * viperMaxGain + 1e-6)
    if (viperMaxGain === 4) expect(peak).toBeLessThan(0.04)
    last = peak
  }
})

it('keeps older profiles dry, validates parameter ranges and resets only track effects', () => {
  const p = structuredClone(defaults)
  update(p, { replay: true, effectsOn: false })
  expect(p.viperEnabled).toBe(false)
  update(p, {
    viperBass: 17.1,
    viperDelay: -3,
    viperCrossfeed: NaN,
    viperTrim: 6.1,
    viperClarityMode: 'wide',
    viperBassMode: 'unknown',
    viperEnabled: 'on',
    viperWet: 101,
    viperImpulse: '../kernel.irs',
    viperMonitor: 'invalid',
    viperRoom: 'unknown',
    viperMaxGain: 25,
    viperCeiling: 1,
    viperAttack: 0,
    viperRatio: -1
  })
  expect(p).toMatchObject(viperDefaults)
  for (const { values } of viperProfiles) {
    update(p, values)
    expect(p).toMatchObject(values)
  }
  resetTrackEffects(p)
  expect(p).toMatchObject({ ...viperDefaults, replay: true, effectsOn: false })
})

it.each([44100, 48000, 88200, 96000, 192000])(
  'renders the requested filter shape and trim at %i Hz',
  (rate) => {
    const { configure, render } = stage(rate)
    const gain = (config: Config, hz: number) => {
      configure(config)
      const x = sine(rate, hz)
      const [out] = render(x)
      return 20 * Math.log10(amplitude(out, rate, hz) / amplitude(x, rate, hz))
    }
    expect(gain({ viperBass: 8, viperBassHz: 160 }, 40)).toBeCloseTo(8, 1)
    expect(gain({ viperBass: 8, viperBassHz: 160 }, 2000)).toBeCloseTo(0, 2)
    expect(gain({ viperBassMode: 'punch', viperBass: 7, viperBassHz: 80 }, 80)).toBeCloseTo(7, 2)
    expect(gain({ viperClarityMode: 'vocal', viperClarity: 6 }, 2700)).toBeCloseTo(6, 2)
    expect(gain({ viperClarityMode: 'air', viperClarity: 5 }, 15000)).toBeGreaterThan(4.5)
    expect(gain({ viperClarity: 5 }, 8000)).toBeGreaterThan(4.5)
    expect(gain({ viperTrim: -5.5 }, 440)).toBeCloseTo(-5.5, 2)
  }
)

it.each([44100, 48000])('keeps the calibrated 78 Hz shelf concentrated in the sub-bass at %i Hz', (rate) => {
  const { configure, render } = stage(rate)
  const level = (hz: number) => {
    configure({ viperReference: true, viperBassMode: 'natural', viperBassHz: 78, viperBass: 17 })
    const [out] = render(sine(rate, hz, 0.02))
    return 20 * Math.log10(amplitude(out, rate, hz) / 0.02)
  }
  expect(level(40)).toBeGreaterThan(10)
  expect(level(100)).toBeLessThan(1)
  expect(Math.abs(level(1000))).toBeLessThan(1)
})

it.each([44100, 48000])('suppresses foldback from the nonlinear paths at %i Hz', (rate) => {
  const { configure, render } = stage(rate)
  for (const [patch, frequency, order] of [
    [{ viperTube: 100 }, 14000, 2],
    [{ viperAnalog: 100 }, 13000, 3],
    [{ viperExciter: 100 }, 7800, 4]
  ] as const) {
    configure(patch)
    const [out] = render(sine(rate, frequency, 0.6))
    const alias = amplitude(out, rate, rate - frequency * order)
    expect(20 * Math.log10(alias / 0.6)).toBeLessThan(-48)
    expect(amplitude(out, rate, frequency)).toBeGreaterThan(0.3)
    configure(patch)
    expect(render(new Float32Array(1024))[0].every((x) => x === 0)).toBe(true)
  }
})

it('applies adjacent EQ differences, preserves the center in field reflections and links detail', () => {
  const { configure, render } = stage()
  const eq = { viperEq: true, viperBands: [0, 0, 0, 0, 0, 8, 8, 8, 8, 8] }
  for (const [f, db] of [
    [40, 0],
    [1000, 4],
    [16000, 8]
  ]) {
    configure(eq)
    expect(20 * Math.log10(amplitude(render(sine(48000, f))[0], 48000, f) / 0.08)).toBeCloseTo(db, 2)
  }
  const impulse = new Float32Array(1024)
  impulse[0] = 0.25
  configure({ viperField: 100 })
  const [l, r] = render(impulse, new Float32Array(1024))
  expect(Math.abs(r[Math.round(48000 * 0.0023)])).toBeGreaterThan(0.01)
  expect(l.every((v, i) => Math.abs(v + r[i] - impulse[i]) < 1e-6)).toBe(true)
  configure({ viperClarityMode: 'xhifi', viperClarity: 8 })
  const x = sine(48000, 4600, 0.2)
  const [left, right] = render(
    x,
    x.map((v) => v * 0.25)
  )
  expect(left.every((v, i) => Math.abs(v - right[i] * 4) < 1e-6)).toBe(true)
})

it('generates harmonics without retaining DC and bounds hot signals before the final limiter', () => {
  const { configure, render } = stage()
  for (const config of [{ viperTube: 80 }, { viperBassMode: 'harmonic', viperBass: 9, viperBassHz: 120 }]) {
    configure(config)
    const [y] = render(sine(48000, 60, 0.3))
    expect(amplitude(y, 48000, 120)).toBeGreaterThan(0.005)
    expect(amplitude(y, 48000, 0)).toBeLessThan(0.0001)
    const hot = sine(48000, 80, 4)
    for (const limiter of [false, true]) {
      configure(config, true, limiter)
      const max = render(hot)[0].reduce((m, x) => Math.max(m, Math.abs(x)), 0)
      expect(max).toBeGreaterThan(0.93)
      expect(max).toBeLessThanOrEqual(limiter ? 0.980001 : 1)
    }
  }
})

it('keeps the stereo center intact, delays only the side signal and clears feedback on seek', () => {
  const { configure, render } = stage()
  const impulse = new Float32Array(2048),
    zero = new Float32Array(2048)
  impulse[0] = 0.5
  configure({ viperSurround: 100, viperDelay: 10 })
  const [l, r] = render(impulse, zero)
  expect(Math.abs(r[480])).toBeGreaterThan(0.05)
  expect(l.every((v, i) => Math.abs(v + r[i] - impulse[i]) < 1e-6)).toBe(true)
  configure({ viperCrossfeed: 100 })
  expect(render(impulse, zero)[1][14]).toBeGreaterThan(0.006)
  configure({ viperCrossfeed: 100, viperSurround: 80 })
  expect(render(impulse).every((a) => a.every((v, i) => v === impulse[i]))).toBe(true)
  configure({ viperCrossfeed: 100, viperSurround: 80, mono: true })
  expect(render(impulse, zero)[1].every((v) => v === 0)).toBe(true)
  configure({ viperBass: 3, viperSurround: 100, viperTube: 55 })
  render(impulse.subarray(0, 128), zero.subarray(0, 128))
  configure({ viperBass: 3, viperSurround: 100, viperTube: 55 })
  expect(render(zero).every((a) => a.every((v) => v === 0))).toBe(true)
})

it('keeps both channels bounded through rapid edits at the highest output rate', () => {
  const { configure, render } = stage(192000)
  const signal = sine(192000, 110, 0.75)
  const right = sine(192000, 8000, 0.75)
  // Change faster than the ramp and wrap the 30 ms delay line several times.
  for (let i = 0; i < 160; i++) {
    configure(
      {
        ...viperProfiles[i % viperProfiles.length].values,
        viperBass: 12,
        viperBassHz: i % 2 ? 40 : 200,
        viperSurround: 100,
        viperTube: 100,
        viperDelay: i % 2 ? 1 : 30
      },
      false
    )
    const block = (x: Float32Array) => x.subarray(i * 128, (i + 1) * 128)
    for (const channel of render(block(signal), block(right))) {
      expect(channel.every((v) => Math.abs(v) <= 1)).toBe(true)
      expect(channel.some((v) => Math.abs(v) > 0.01)).toBe(true)
    }
  }
})

it('eases sustained subwoofer resonance without ducking vocals or changing channel balance', () => {
  const { configure, render } = stage()
  function response(level: number) {
    configure({ viperBassMode: 'subwoofer', viperBassHz: 100, viperBass: 12, viperTrim: -12 })
    const voice = sine(48000, 2000, 0.1)
    const chord = sine(48000, 70, level).map((x, i) => x + voice[i])
    const [l, r] = render(
      chord,
      chord.map((x) => x / 2)
    )
    expect(l.every((x, i) => Math.abs(x - r[i] * 2) < 1e-6)).toBe(true)
    expect(amplitude(l, 48000, 2000)).toBeCloseTo(0.1 * 10 ** (-12 / 20), 3)
    return amplitude(l, 48000, 70)
  }
  const quiet = response(0.02),
    medium = response(0.2),
    loud = response(0.5)
  expect(quiet).toBeCloseTo(0.02, 3)
  expect(loud).toBeGreaterThan(medium)
  expect(loud / 0.5).toBeLessThan(0.6)
})

it('separates the classic bass, clarity and spectral extension modes', () => {
  const { configure, render } = stage()
  function response(c: Config, f: number, out = f, level = 0.08) {
    configure(c)
    return amplitude(render(sine(48000, f, level))[0], 48000, out) / level
  }
  const sub = { viperBassMode: 'subwoofer', viperBassHz: 100, viperBass: 9 }
  expect(response(sub, 72)).toBeGreaterThan(response(sub, 180) * 1.8)
  expect(response({ viperBassMode: 'pure', viperBass: 8 }, 60, 120)).toBeGreaterThan(0.01)
  expect(response({ viperExciter: 100 }, 5200, 10400)).toBeGreaterThan(0.04)
  expect(response({ viperExciter: 100 }, 100, 200)).toBeLessThan(0.00001)
  expect(response({ viperClarity: 5, viperClarityMode: 'ozone' }, 5200, 10400)).toBeGreaterThan(0.01)
  const detail = { viperClarity: 6, viperClarityMode: 'xhifi' }
  expect(response(detail, 4800)).toBeGreaterThan(response(detail, 4800, 4800, 0.35))
  expect(response({ viperAnalog: 100 }, 14000)).toBeLessThan(response({ viperAnalog: 100 }, 300))
  const adaptive = { viperDynamic: 100 }
  expect(response(adaptive, 50)).toBeGreaterThan(response(adaptive, 50, 50, 0.55) * 1.35)
  expect(response({ ...adaptive, viperMonitor: 'phones' }, 60)).toBeGreaterThan(
    response({ ...adaptive, viperMonitor: 'speaker' }, 60)
  )
})

it.each([44100, 48000])('releases AGC boost on loud entries and gaps at %i Hz', (rate) => {
  const { configure, render } = stage(rate)
  const block = (level: number, seconds: number) =>
    render(new Float32Array(Math.round(rate * seconds)).fill(level))[0]
  configure({ viperAgc: 100, viperMaxGain: 6, viperTarget: -18 })
  block(0.025, 1)
  expect(block(0.35, 0.25)[Math.round(rate * 0.03)]).toBeLessThan(0.17)
  const boosted = block(0.025, 1)
  expect(boosted.at(-1)).toBeGreaterThan(0.115)
  expect(block(0.0002, 0.25)[Math.round(rate * 0.15)]).toBeCloseTo(0.0002, 6)
  configure({ viperReference: true, viperAgc: 100, viperMaxGain: 6, viperTarget: -18 })
  block(0.025, 1)
  const onset = block(0.35, 0.25)[Math.round(rate * 0.03)]
  expect(onset).toBeGreaterThan(0.18)
  expect(onset).toBeLessThan(0.27)
  block(0.025, 1)
  expect(block(0.0002, 0.25)[Math.round(rate * 0.15)]).toBeCloseTo(0.0002, 6)
})

it('links the gain detectors, gates silence and limits sample peaks', () => {
  const { configure, render } = stage()
  const steady = (level: number) => new Float32Array(48000).fill(level)
  configure({ viperAgc: 100, viperMaxGain: 2 })
  const [a, b] = render(steady(0.025), steady(0.0125))
  expect(a.at(-1)).toBeCloseTo(0.05, 3)
  expect(b.at(-1)).toBeCloseTo(0.025, 3)
  configure({ viperAgc: 100 })
  expect(render(steady(0.0002))[0].at(-1)).toBeCloseTo(0.0002, 6)
  configure({ viperFet: true, viperThreshold: -20, viperRatio: 4 })
  const [l, r] = render(steady(0.4), steady(0.1))
  expect(l.at(-1)).toBeCloseTo(0.1 * 4 ** 0.25, 4)
  expect(l[0]).toBeGreaterThan(l[1000])
  expect(r.at(-1)).toBeCloseTo(l[47999] / 4, 5)
  configure({ viperCeiling: -6 })
  const loud = render(steady(0.9), steady(0.3))
  expect(loud[0].every((v) => v <= 10 ** (-6 / 20))).toBe(true)
  expect(loud[1][0]).toBeCloseTo(10 ** (-6 / 20) / 3, 5)
})

it('varies center and side independently, folds deep bass and clears room reflections', () => {
  const { configure, render } = stage()
  const signal = sine(48000, 40),
    anti = signal.map((x) => -x)
  configure({ viperMonoBass: 100 })
  expect(amplitude(render(signal, anti)[0], 48000, 40)).toBeLessThan(0.03)
  expect(amplitude(render(signal)[0], 48000, 40)).toBeCloseTo(0.08, 5)
  configure({ viperCenter: 6 })
  expect(amplitude(render(signal)[0], 48000, 40)).toBeCloseTo(0.08 * 10 ** 0.3, 5)
  configure({ viperField: 100 })
  const side = sine(48000, 2000)
  expect(
    amplitude(
      render(
        side,
        side.map((x) => -x)
      )[0],
      48000,
      2000
    )
  ).toBeGreaterThan(0.12)
  const impulse = new Float32Array(1536),
    zero = new Float32Array(1536)
  impulse[0] = 0.25
  configure({ viperRoom: 'cinema' })
  expect(render(impulse)[0][Math.round(48000 * 0.0052)]).toBeCloseTo(0.25 * 0.18, 5)
  render(impulse.subarray(0, 128))
  configure({ viperRoom: 'studio' })
  expect(render(zero)[0].every((x) => x === 0)).toBe(true)
  configure({ viperRoom: 'hall', viperCenter: 6, viperMonoBass: 100, mono: true })
  expect(render(impulse)[0]).toEqual(impulse)
})

it('finishes the ramp on schedule even when other settings resend the same plan', () => {
  const { configure, render } = stage()
  const block = new Float32Array(128).fill(0.25)
  configure({ viperTrim: -12 })
  let end = 0
  // At 48 kHz the 12 ms transition should end inside the fifth block.
  for (let i = 0; i < 5; i++) {
    configure({ viperTrim: -3 }, false)
    const [out] = render(block)
    expect(out[0]).toBeGreaterThanOrEqual(end)
    end = out[127]
  }
  expect(end).toBeCloseTo(0.25 * 10 ** (-3 / 20), 6)
})

it('ramps live changes and returns to exact bypass with no latency', () => {
  const { configure, render } = stage()
  const dc = new Float32Array(1024).fill(0.3)
  configure({ viperTrim: -12 }, false)
  const [wet] = render(dc)
  expect(wet[0]).toBeCloseTo(0.3, 2)
  expect(wet.at(-1)).toBeLessThan(0.08)
  configure({ viperEnabled: false }, false)
  const [dry] = render(dc)
  expect(dry[0]).toBeCloseTo(wet[1023], 2)
  expect(dry.at(-1)).toBe(dc[0])
  const input = sine(48000, 440)
  expect(render(input)[0].every((v, i) => v === input[i])).toBe(true)
})

it.each([44100, 48000, 96000, 192000])(
  'distinguishes each FET control at %i Hz using matched input and a fixed baseline',
  (rate) => {
    const { configure, render } = stage(rate)
    // Cross the knee in both directions. The last third exposes the recovery
    // phase and makes a percentage accidentally applied per sample detectable.
    const x = Float32Array.from({ length: Math.floor(rate * 0.36) }, (_, i) => {
      const t = i / rate
      return (t < 0.1 ? 0.117 : t < 0.18 ? 0.52 : 0.07) * Math.sin(2 * Math.PI * 1000 * t)
    })
    const reference = {
      viperFet: true,
      viperThreshold: -20,
      viperAttack: 6,
      viperRatio: 5,
      viperRelease: 65
    }
    const run = (patch: Config = {}) => {
      configure({ ...reference, ...patch })
      const [a, b] = render(
        x,
        x.map((n) => n / 2)
      )
      expect(a.every((v, i) => Number.isFinite(v) && Math.abs(v - 2 * b[i]) < 1e-6)).toBe(true)
      return a
    }
    const base = run()
    const delta = (a: Float32Array, b = base) => a.reduce((d, n, i) => Math.max(d, Math.abs(n - b[i])), 0)
    for (const patch of [
      { viperKnee: 0 },
      { viperKnee: 18 },
      { viperAutoKnee: true },
      { viperMakeup: 3 },
      { viperAutoGain: true },
      { viperCrest: 8 },
      { viperAutoAttack: true },
      { viperAutoRelease: true },
      { viperAdapt: 500 },
      { viperKneeGain: 50 },
      { viperAttack: 1 },
      { viperRelease: 300 },
      { viperRatio: 12 },
      { viperThreshold: -15 }
    ])
      expect(delta(run(patch)), Object.keys(patch)[0]).toBeGreaterThan(0.0003)
    const first = run({ viperKneeGain: 25 }),
      last = run({ viperKneeGain: 85 })
    expect(delta(last)).toBeGreaterThan(delta(first) * 1.1)
    expect(delta(run({ viperAgc: 70, viperAutoGain: true }), run({ viperAgc: 70 }))).toBe(0)
    expect(delta(run({ viperAutoKnee: true, viperKnee: 22 }), run({ viperAutoKnee: true }))).toBe(0)
  },
  // Each rate renders twenty full envelopes through the actual worklet in a VM.
  20000
)

it.each([44100, 48000])(
  'diffuses reflections and preserves ringing when changing wet level at %i Hz',
  (rate) => {
    const { configure, render } = stage(rate)
    const patch = { viperVerb: true, viperArea: 8, viperDamping: 22, viperReverbWet: 80, viperDry: 0 }
    const impulse = new Float32Array(8192)
    impulse[0] = 0.4
    const tail = (wet: number, viperReference = false) => {
      configure({ ...patch, viperReference })
      const [early] = render(impulse)
      expect(
        early.slice(0, Math.floor(rate * 0.16)).filter((x) => Math.abs(x) > 1e-5).length
      ).toBeGreaterThan(2000)
      if (wet !== 80) configure({ ...patch, viperReference, viperReverbWet: wet }, false)
      const [late] = render(new Float32Array(24576))
      return late.slice(4352).reduce((sum, x) => sum + x * x, 0)
    }
    expect(tail(40) / tail(80)).toBeCloseTo(0.25, 4)
    expect(tail(40, true) / tail(80, true)).toBeCloseTo(0.25, 4)
  }
)

it('renders independent area, width, damping and mix, fades old rooms and resets the tail', () => {
  const { configure, render } = stage()
  const impulse = new Float32Array(48000)
  impulse[0] = 0.4
  const zero = new Float32Array(impulse.length)
  const config = {
    viperVerb: true,
    viperDry: 0,
    viperReverbWet: 100,
    viperArea: 4,
    viperRoomWidth: 4,
    viperDamping: 30
  }
  const response = (p: Config = {}) => {
    configure({ ...config, ...p })
    return render(impulse)
  }
  const [a, b] = response()
  const energy = (x: Float32Array) => x.reduce((s, n) => s + n * n, 0)
  expect(a[0]).toBe(0)
  expect(energy(a)).toBeGreaterThan(0.01)
  expect(energy(a.slice(-4800))).toBeLessThan(0.00001)
  expect(energy(a.map((n, i) => n - b[i]))).toBeGreaterThan(0.001)
  for (const patch of [{ viperArea: 10 }, { viperRoomWidth: 9 }, { viperDamping: 0 }]) {
    const [changed] = response(patch)
    expect(energy(a.map((n, i) => n - changed[i]))).toBeGreaterThan(0.001)
  }
  const [monoL, monoR] = response({ mono: true })
  expect(monoL.every((n, i) => n === monoR[i])).toBe(true)
  const [mix] = response({ viperDry: 50, viperReverbWet: 50 })
  expect(mix[0]).toBeCloseTo(0.2, 6)
  expect(energy(mix.slice(1)) / energy(a)).toBeCloseTo(0.25, 4)
  render(impulse.slice(0, 1024))
  configure({ ...config, viperArea: 10 }, false)
  configure(config, true)
  expect(energy(render(zero)[0])).toBe(0)
})

it('preserves a flat graphic EQ gain, cascades DDC only once and observes the lower ceiling', () => {
  const { configure, render, correct } = stage()
  const x = sine(48000, 1000, 0.04)
  const eq = { viperEq: true, viperBands: Array(10).fill(6) }
  correct('scalar', [1.5, 0, 0, 0, 0])
  configure(eq)
  expect(amplitude(render(x)[0], 48000, 1000)).toBeCloseTo(0.04 * 1.5 * 10 ** 0.3, 5)
  correct('off')
  for (const [ceiling, limiter, expected] of [
    [-4, true, -4],
    [0, true, -0.5],
    [-7, false, -7]
  ] as const) {
    configure({ ...eq, viperCeiling: ceiling, viperTrim: 6 }, true, limiter)
    const [l, r] = render(sine(48000, 1000, 0.73), sine(48000, 1000, 0.365))
    expect(20 * Math.log10(Math.max(...l))).toBeCloseTo(expected, 3)
    expect(l.every((n, i) => Math.abs(n - r[i] * 2) < 1e-5)).toBe(true)
  }
})
