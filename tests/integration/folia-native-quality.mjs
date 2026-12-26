// Run from the built app root. Only the model and generated diagnostic signals are read.
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildSync } from 'esbuild'

assert.ok(process.env.LIGHTMUSIC_TEST_MIX_DIR)
const bundle = buildSync({
  stdin: { contents: "export { stemWindow, windowSamples } from './src/core/foliaAnalysis'; export { rate, overlap } from './src/core/stemMixer'", resolveDir: process.cwd() },
  format: 'esm', bundle: true, write: false
})
const { stemWindow, windowSamples, rate, overlap } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

// Deterministic, untuned probes. Each reference exists before the sum is formed.
// A short tail exercises the actual reflected context and the final crossfade.
const frames = rate * 12 + 4017
const stereo = () => new Float32Array(2 * frames)
const refs = Array.from({ length: 4 }, stereo)
const pcm = new Int16Array(2 * frames)
const mix = stereo()
let seed = 1759
function noise() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2147483648 - 1
}
const tau = Math.PI * 2
let last = 0, pulse = 0, bass = 0, phase = 0, band = 0
for (let i = 0; i < frames; i++) {
  const t = i / rate
  if (i === pulse) {
    last = i
    pulse += Math.round(rate * (0.16 + 0.19 * (1 + noise())))
  }
  const u = (i - last) / rate
  const drum = 0.32 * Math.exp(-27 * u) * (noise() + Math.sin(tau * (80 * u + 320 * u * u)))
  bass += tau * (65 + 24 * Math.sin(1.7 * t)) / rate
  const low = 0.09 * (Math.sin(bass) + 0.28 * Math.sin(2 * bass))
  band = 0.94 * band + 0.06 * noise()
  const texture = 0.46 * band * Math.sin(tau * 2243 * t)
  const f = 184 + 18 * Math.sin(4.1 * t) + 5 * Math.sin(31 * t)
  phase += tau * f / rate
  let voiced = 0
  for (let h = 1; h <= 16; h++) {
    const formant = (center, width) => Math.exp(-(((f * h - center) / width) ** 2))
    voiced += Math.sin(h * phase) * (0.35 / h + formant(640, 140) + 0.42 * formant(1170, 180) + 0.15 * formant(2510, 240))
  }
  for (let c = 0; c < 2; c++) {
    const j = 2 * i + c
    refs[0][j] = drum
    refs[1][j] = low
    refs[2][j] = texture * (c ? 0.36 : 1)
    refs[3][j] = 0.075 * voiced * (0.68 + 0.32 * Math.sin(t * 13.1))
    const sample = Math.round(32768 * refs.reduce((sum, ref) => sum + ref[j], 0))
    assert.ok(Math.abs(sample) < 32768)
    pcm[j] = sample
    mix[j] = sample / 32768
  }
}

function score(ref, estimate) {
  let a = 0, b = 0, ab = 0, aa = 0, bb = 0
  for (let i = 0; i < ref.length; i++) {
    const x = ref[i], y = estimate[i]
    a += x
    b += y
    ab += x * y
    aa += x * x
    bb += y * y
  }
  const projected = (ab - a * b / ref.length) ** 2 / (aa - a * a / ref.length)
  return 10 * Math.log10(projected / (bb - b * b / ref.length - projected))
}

// Drive the same compiled native utility as Electron, including model verification,
// stereo tensor layout, residual and trimming. Adapt only Electron's message port.
const port = new EventEmitter()
port.postMessage = data => port.emit('response', data)
process.parentPort = port
await import(pathToFileURL(resolve('out/main/foliaNative.js')).href)
async function send(data) {
  const result = once(port, 'response', { signal: AbortSignal.timeout(20000) })
  assert.ok(port.emit('message', { data }))
  return (await result)[0]
}

const fixture = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-probes-'))
process.once('exit', () => fixture.remove())
const dir = resolve(process.env.LIGHTMUSIC_TEST_MIX_DIR)
assert.equal(await send({ task: 'live', dir, temp: fixture.path }), 'ready')
const out = refs.map(stereo)
for (let start = 0; start < frames; start += windowSamples) {
  const index = start / windowSamples
  const part = stemWindow(pcm, start)
  const { channels, offset } = await send({ index, part, count: frames })
  const first = Math.round(offset * rate)
  assert.equal(first, start - (index ? overlap : 0))
  assert.equal(channels.length, 4)
  for (const [k, pair] of channels.entries()) {
    for (const [c, samples] of pair.entries()) {
      assert.equal(samples.length, start - first + part.samples)
      for (let i = 0; i < samples.length; i++) {
        const j = (first + i) * 2 + c
        const wet = index && i < overlap ? i / overlap : 1
        out[k][j] += (samples[i] - out[k][j]) * wet
      }
    }
  }
}
let error = 0
for (let j = 0; j < mix.length; j++) error = Math.max(error, Math.abs(out.reduce((sum, track) => sum + track[j], 0) - mix[j]))
assert.ok(error < 1e-6)
console.log('Max stereo sum error', error)
for (const [k, name] of ['drums', 'bass', 'other (residual)', 'vocals'].entries()) {
  const before = score(refs[k], mix), after = score(refs[k], out[k])
  assert.ok(Number.isFinite(after) && Number.isFinite(before))
  console.log(name, 'SI-SDR dB (mixture, separated, improvement)', [before, after, after - before].map(v => +v.toFixed(3)))
  assert.ok(after > before, name + ' must improve over the unseparated diagnostic mixture')
}
