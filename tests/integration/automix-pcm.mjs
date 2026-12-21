import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Fourfold windowed-sinc interpolation for spotting inter-sample overs.
// Finite support, no extrapolation past the ends. Not a certified meter.
function interpolatedPeak(data, peak) {
  const taps = 32
  for (const frac of [0.25, 0.5, 0.75]) {
    const weights = Float64Array.from({ length: taps }, (_, i) => {
      const x = Math.PI * (i - (taps / 2 - 1) - frac)
      const w = 0.42 + 0.5 * Math.cos((2 * x) / taps) + 0.08 * Math.cos((4 * x) / taps)
      return (Math.sin(x) / x) * w
    })
    const scale = weights.reduce((a, b) => a + b, 0)
    for (let start = 0; start + 2 * (taps - 1) < data.length; start++) {
      let sum = 0
      for (let i = 0; i < taps; i++) sum += weights[i] * data[start + 2 * i]
      peak = Math.max(peak, Math.abs(sum / scale))
    }
  }
  return peak
}

// Replay the actual output processor with the existing 128-frame lookahead.
// Keep the delayed samples at both ends when comparing the same timestamps.
export function guardMix(data, rate = 44100) {
  let Signal
  compileFunction(
    readFileSync(new URL('../../src/renderer/src/audio/signal.js', import.meta.url), 'utf8'),
    ['sampleRate', 'AudioWorkletProcessor', 'registerProcessor']
  )(
    rate,
    class {
      port = {}
    },
    (name, Ctor) => {
      if (name === 'light-signal') Signal = Ctor
    }
  )
  const proc = new Signal({ processorOptions: { lookahead: true } })
  proc.port.onmessage({ data: { type: 'mixGuard', active: true } })
  const block = 128
  const input = [new Float32Array(block), new Float32Array(block)]
  const output = input.map((c) => c.slice())
  const result = new Float32Array(data.length)
  for (let i = 0; i < data.length + 2 * block; i += block * 2) {
    for (let j = 0; j < block; j++) {
      input[0][j] = data[i + 2 * j] ?? 0
      input[1][j] = data[i + 2 * j + 1] ?? 0
    }
    proc.process([input], [output])
    if (i === 0) continue
    for (let j = 0; j < block; j++) {
      const pos = i - 2 * block + 2 * j
      result[pos] = output[0][j]
      result[pos + 1] = output[1][j]
    }
  }
  return result
}

// Inputs are interleaved stereo Float32, 44.1 kHz. Only report measurements,
// never include filenames, metadata, raw samples or local paths in the log.
export function measure(data, rate = 44100) {
  assert.ok(Number.isSafeInteger(rate) && rate >= 8000)
  const frame = Math.round(rate / 100) * 2
  assert.ok(data.length >= frame * 10 && !(data.length % 2))
  const delta = []
  let peak = 0,
    clips = 0,
    power = 0,
    previous,
    short = 0,
    quiet = 0,
    run = 0,
    step = 0
  for (let i = 0; i < data.length; i++) {
    const v = data[i]
    assert.ok(Number.isFinite(v), 'non-finite PCM')
    if (Math.abs(v) >= 1) clips++
    if (i >= 2) step = Math.max(step, Math.abs(v - data[i - 2]))
    peak = Math.max(peak, Math.abs(v))
    power += v * v
    short += v * v
    if ((i + 1) % frame === 0) {
      run = short / frame < 10 ** -6.5 ? run + 10 : 0
      quiet = Math.max(quiet, run)
      short = 0
    }
    if ((i + 1) % (frame * 5) === 0) {
      let sum = 0
      for (let k = i + 1 - frame * 5; k <= i; k++) sum += data[k] ** 2
      const level = 10 * Math.log10(Math.max(sum / (frame * 5), 1e-12))
      if (previous !== undefined) delta.push(Math.abs(level - previous))
      previous = level
    }
  }
  const fix = (x) => Number(x.toFixed(3))
  const interp = interpolatedPeak(data, peak)
  delta.sort((x, y) => x - y)
  return {
    peak: fix(peak),
    interpolated: fix(interp),
    rmsDb: fix(10 * Math.log10(power / data.length)),
    p95Db: fix(delta[Math.ceil(delta.length * 0.95) - 1]),
    maxDb: fix(delta.at(-1)),
    step: fix(step),
    clips,
    quietMs: quiet
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2]
  assert.ok(dir, 'Supply a local directory with 14 s stereo f32 renders')
  const pairs = process.argv.slice(3)
  for (const pair of pairs.length ? pairs : ['ab', 'bc', 'ca']) {
    assert.match(pair, /^[a-z]{2}$/)
    for (const mode of ['folia', 'hy', 'light', 'stems']) {
      const bytes = readFileSync(join(dir, mode + '-' + pair + '.f32'))
      assert.equal(bytes.length, 14 * 44100 * 8)
      const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
      console.log(pair, mode, JSON.stringify(measure(pcm)))
      if (mode === 'light' || mode === 'stems') {
        const protectedPcm = guardMix(pcm)
        console.log(
          pair,
          mode + '-guard',
          JSON.stringify({ ...measure(protectedPcm), equal: pcm.every((v, i) => v === protectedPcm[i]) })
        )
      }
    }
  }
}
