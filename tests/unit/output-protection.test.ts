import { compileWorklet } from '../helpers/audio-worklet'
import { measurePeaks } from '../audio/viper-reference/true-peak.mjs'
import { expect, it } from 'vitest'

const loadWorklet = compileWorklet('signal')
const block = 128

function processor(sampleRate = 48000) {
  interface Processor {
    port: { onmessage: (e: { data: Record<string, unknown> }) => void }
    process: (input: Float32Array[][], output: Float32Array[][]) => void
  }
  let Signal!: new (options: { processorOptions: { lookahead: boolean } }) => Processor
  loadWorklet(sampleRate, (name: string, type: typeof Signal) => {
    if (name === 'light-signal') Signal = type
  })
  const fx = new Signal({ processorOptions: { lookahead: true } })
  const out = [new Float32Array(block), new Float32Array(block)]
  return {
    configure: (data: Record<string, unknown>) => fx.port.onmessage({ data }),
    run(left: Float32Array, right = left) {
      fx.process([[left, right]], [out])
      return out
    }
  }
}

it('enables the AutoMix guard without resetting FX or inserting another delay block', () => {
  const fx = processor()
  const low = new Float32Array(block).fill(0.18)
  fx.configure({ reset: true, taps: [0.5] })
  fx.run(low)
  fx.configure({ type: 'mixGuard', active: true })
  expect(fx.run(low)[0][0]).toBeCloseTo(0.09, 6)
  expect(fx.run(low)[0][0]).toBeCloseTo(0.09, 6)
  // An FX edit during a handover must leave inter-sample protection active.
  fx.configure({ reset: true })
  const signal = Float32Array.from({ length: block }, (_, j) => (j % 4 < 2 ? 0.9 : -0.9))
  const probe: number[] = []
  fx.run(signal)
  for (let n = 0; n < 45; n++) probe.push(...fx.run(signal)[0])
  const measured = measurePeaks([Float32Array.from(probe)])
  expect(measured.sinc16).toBeLessThan(1)
  expect(measured.sinc16).toBeGreaterThan(0.8)
  fx.configure({ type: 'mixGuard', active: false })
  for (let n = 0; n < 100; n++) fx.run(low)
  expect(fx.run(low)[0]).toEqual(low)
  fx.run(signal)
  expect(fx.run(signal)[0]).toEqual(signal)
})

for (const limiter of [false, true]) {
  it('limits an overloaded FIR without flattening the waveform, limiter=' + limiter, () => {
    const fx = processor()
    fx.configure({ stereo: 100, taps: [1.5, 1.5, 1], limiter, reset: true })
    const y: number[] = []
    let error = 0
    for (let b = 0; b < 375; b++) {
      const x = Float32Array.from(
        { length: block },
        (_, i) => 0.75 * Math.sin(((b * block + i) * 2 * Math.PI) / 48)
      )
      const [l, r] = fx.run(
        x,
        x.map((v) => -v)
      )
      y.push(...l)
      for (let i = 0; i < block; i++) error = Math.max(error, Math.abs(l[i] + r[i]))
    }
    expect(error).toBe(0)
    const peak = Math.max(...y.map(Math.abs))
    // The -0.5 dBTP ceiling applies to processed stereo even with the
    // optional limiter off. A phase-shifted sine peaks between samples.
    expect(peak).toBeLessThanOrEqual(0.944061)
    const peaks = measurePeaks([Float32Array.from(y)])
    expect(peaks.itu4).toBeCloseTo(0.944060876, 5)
    const reconstructed = Math.hypot(y.at(-1)!, y.at(-13)!)
    expect(peaks.sinc16).toBeCloseTo(reconstructed, 4)
    expect(reconstructed).toBeLessThanOrEqual(0.944061)
    expect(reconstructed).toBeGreaterThan(0.942)
    const tail = y.slice(-24000)
    const mag = (h: number) =>
      Math.hypot(
        ...[Math.sin, Math.cos].map(
          (fn) => tail.reduce((s, v, i) => s + v * fn((2 * Math.PI * h * i) / 48), 0) / 12000
        )
      )
    let harmonics = 0
    for (let h = 2; h <= 12; h++) harmonics += mag(h) ** 2
    expect(Math.sqrt(harmonics) / mag(1)).toBeLessThan(0.00001)
  })
}

for (const rate of [32000, 44100, 48000, 96000, 192000]) {
  it('anticipates a boundary transient, links channels and flushes history at ' + rate, () => {
    const fx = processor(rate)
    const quiet = new Float32Array(block).fill(0.25)
    const right = quiet.map((v) => v / 2)
    const zero = new Float32Array(block)
    expect(fx.run(quiet, right)[0]).toEqual(zero)
    expect(fx.run(quiet, right)[0]).toEqual(quiet)
    const spike = quiet.slice()
    spike[0] = 12
    spike[127] = -12
    const [before] = fx.run(
      spike,
      spike.map((v) => v / 2)
    )
    expect(before[0]).toBeCloseTo(0.25, 3)
    expect(before[127]).toBeCloseTo(0.25 / 12, 6)
    const [l, r] = fx.run(quiet, right)
    expect(l[0]).toBe(1)
    expect(l[127]).toBe(-1)
    expect(r.every((v, i) => v === l[i] / 2)).toBe(true)
    expect(fx.run(quiet)[0][0]).toBeCloseTo(0.25 / 12, 6)
    for (let i = 0; i < rate / block; i++) fx.run(quiet)
    expect(fx.run(quiet)[0][0]).toBeCloseTo(0.25, 3)
    fx.configure({ reset: true })
    expect(fx.run(zero)[0]).toEqual(zero)
  })
}

it('keeps FIR, side, center and pitch transitions continuous through repeated edits', () => {
  const fx = processor()
  const x = new Float32Array(block).fill(0.15),
    r = x.map((v) => -v)
  fx.run(x, r)
  let previous = x[0],
    step = 0
  for (let b = 0; b < 28; b++) {
    if (b === 0 || b === 9) fx.configure({ stereo: 100, taps: [1, 1] })
    if (b === 2 || b === 16) fx.configure({ karaoke: 100, pitch: 5 })
    if (b === 21) fx.configure({})
    const [l] = fx.run(x, r)
    for (const v of l) {
      step = Math.max(step, Math.abs(v - previous))
      previous = v
    }
    if (b === 15) expect(previous).toBeCloseTo(0.6, 5)
  }
  expect(step).toBeLessThan(0.002)
  expect(previous).toBeCloseTo(0.15, 6)
})

it('contains a full length high-gain FIR and restores silence on seek', () => {
  const fx = processor()
  const x = new Float32Array(block).fill(0.99)
  const taps = Array(257).fill(8)
  fx.configure({ taps, reset: true })
  for (let b = 0; b < 12; b++) {
    const [l] = fx.run(x)
    expect(l.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true)
  }
  fx.configure({ taps, reset: true })
  x.fill(0)
  for (let b = 0; b < 4; b++) expect(fx.run(x)[0]).toEqual(x)
})

it('limits intersample peaks while keeping neutral PCM exact and stereo gains linked', () => {
  const fx = processor()
  const x = Float32Array.from({ length: block }, (_, i) => i % 4 < 2 ? 0.85 : -0.85)
  const y = x.map((v) => -v / 2)
  fx.run(x, y)
  expect(fx.run(x, y)[0]).toEqual(x)
  fx.configure({ limiter: true, reset: true })
  fx.run(x, y)
  const [l, r] = fx.run(x, y)
  // With this phase, the peak of the 12 kHz sinusoid is sqrt(2) times
  // its sample peak. A sample-only limiter lets 1.20 through unchanged.
  expect(Math.SQRT2 * Math.max(...l)).toBeLessThan(0.946)
  expect(Math.SQRT2 * Math.max(...l)).toBeGreaterThan(0.88)
  expect(r.every((v, i) => v === -l[i] / 2)).toBe(true)
})

it('detects a reconstructed peak spanning consecutive render blocks, with no extra delay', () => {
  const fx = processor()
  fx.configure({ limiter: true, reset: true })
  const a = new Float32Array(block), b = new Float32Array(block)
  a[127] = b[0] = 0.92
  expect(fx.run(a)[0].every((v) => v === 0)).toBe(true)
  const last = fx.run(b)[0][127]
  const first = fx.run(new Float32Array(block))[0][0]
  expect(last).toBeGreaterThan(0.7)
  expect(first).toBeCloseTo(last, 6)
  // The two-sample midpoint for ideal sinc reconstruction.
  expect((first + last) * 2 / Math.PI).toBeLessThan(0.96)
})

it('releases a small crest promptly while sustaining gain reduction on deep overload', () => {
  const test = (sample: number) => {
    const fx = processor()
    fx.configure({ protect: true, reset: true })
    const x = new Float32Array(block).fill(0.2)
    for (let b = 0; b < 10; b++) fx.run(x)
    const pulse = x.slice()
    pulse[64] = sample
    fx.run(pulse)
    const start = fx.run(x)[0][127] / 0.2
    for (let b = 0; b < 18; b++) fx.run(x)
    const end = fx.run(x)[0][127] / 0.2
    return (end - start) / (1 - start)
  }
  expect(test(1.01)).toBeGreaterThan(0.6)
  expect(test(3.2)).toBeLessThan(0.12)
})

it('restores unprocessed full-scale PCM with a finite fade after protection is disabled', () => {
  const fx = processor()
  const x = new Float32Array(block).fill(1)
  fx.configure({ protect: true })
  fx.run(x)
  let last = fx.run(x)[0][127]
  expect(last).toBeLessThan(0.95)
  fx.configure({ protect: false })
  for (let b = 0; b < 35; b++) {
    const [left] = fx.run(x)
    for (const value of left) {
      expect(Math.abs(last - value)).toBeLessThan(0.0001)
      last = value
    }
  }
  expect(last).toBe(1)
})

for (const ratio of [1, 2, 4, 8]) {
  it('compresses above threshold without boosting the quiet channel, ratio=' + ratio, () => {
    const fx = processor()
    const dc = (db: number) => new Float32Array(block).fill(10 ** (db / 20))
    const quiet = dc(-30),
      loud = dc(-6),
      right = dc(-26)
    fx.configure({ threshold: -18, ratio, reset: true })
    fx.run(quiet)
    expect(fx.run(quiet)[0]).toEqual(quiet)
    for (let b = 0; b < 80; b++) fx.run(loud, right)
    const [a, b] = fx.run(loud, right)
    expect(20 * Math.log10(a[127])).toBeCloseTo(-18 + 12 / ratio, 4)
    expect(b[127] / a[127]).toBeCloseTo(0.1, 5)
    fx.configure({ ratio: 1 })
    let last = a[127]
    for (let j = 0; j < 60; j++) {
      for (const sample of fx.run(loud, right)[0]) {
        expect(sample - last).toBeLessThan(0.002)
        last = sample
      }
    }
    expect(last).toBe(loud[0])
  })
}
