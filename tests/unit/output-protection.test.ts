import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const code = readFileSync('src/renderer/src/audio/signal.js', 'utf8')
const block = 128

function processor(sampleRate = 48000) {
  interface Processor {
    port: { onmessage: (e: { data: Record<string, unknown> }) => void }
    process: (input: Float32Array[][], output: Float32Array[][]) => void
  }
  let Signal!: new (options: { processorOptions: { lookahead: boolean } }) => Processor
  runInNewContext(code, {
    sampleRate,
    AudioWorkletProcessor: class {
      port = {}
    },
    registerProcessor(name: string, type: typeof Signal) {
      if (name === 'light-signal') Signal = type
    }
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
    expect(peak).toBeGreaterThan(0.943)
    const reconstructed = Math.hypot(y.at(-1)!, y.at(-13)!)
    expect(reconstructed).toBeCloseTo(0.944060876, 4)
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
