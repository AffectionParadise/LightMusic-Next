import fs from 'node:fs'
import { compileFunction } from 'node:vm'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const { list, tones, probes, magnitude } = JSON.parse(fs.readFileSync('full.json'))
const mode = process.argv[2]
if (!['before', 'after', 'orig'].includes(mode)) throw Error('Choose orig, before or after')
const hz = 48000
const read = (path) => {
  const buf = fs.readFileSync(path),
    x = new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2)
  if (x.length !== 147456 * 2) throw Error('incomplete capture')
  return [0, 1].map((ch) => Float32Array.from({ length: x.length / 2 }, (_, i) => x[2 * i + ch] / 32768))
}
const input = read('in.pcm')
const root = resolve(
  process.argv[4] ?? fileURLToPath(new URL('../../../src/renderer/src/audio/', import.meta.url))
)
const { viperDefaults } = await import('../../../src/shared/viper.ts')
registerHooks({
  resolve(specifier, ctx, next) {
    if (specifier === '../../../shared/viper')
      return { url: new URL('../../../src/shared/viper.ts', import.meta.url).href, shortCircuit: true }
    return next(specifier, ctx)
  }
})
const { viperPlan } = await import(pathToFileURL(resolve(root, 'viper.ts')).href)
let Processor
compileFunction(fs.readFileSync(resolve(root, 'signal.js'), 'utf8'), [
  'sampleRate',
  'AudioWorkletProcessor',
  'registerProcessor'
])(
  hz,
  class {
    port = {}
  },
  (name, T) => {
    if (name === 'light-signal') Processor = T
  }
)
function render(patch) {
  const fx = new Processor()
  const p = {
    ...viperDefaults,
    viperReference: mode !== 'before',
    mono: false,
    viperEnabled: true,
    viperBass: 0,
    viperClarity: 0,
    viperTrim: 0,
    ...patch
  }
  if (patch.ddc)
    fx.port.onmessage({
      data: { type: 'ddc', plan: { key: 'low', gain: 1, coefficients: [0.125, 0, 0, -0.875, 0] } }
    })
  const plan = viperPlan(p, hz)
  fx.port.onmessage({ data: { viper: plan, reset: true, limiter: false } })
  let source = input
  if (patch.irCross != null) {
    const file = fs.readFileSync(
      'convolution/' + (mode === 'before' ? 'before' : 'after') + patch.irCross + '.f32'
    )
    const samples = new Float32Array(file.buffer, file.byteOffset, file.length / 4)
    if (samples.length !== input[0].length * 2) throw Error('incomplete convolution')
    source = [samples.slice(0, samples.length / 2), samples.slice(samples.length / 2)]
  }
  const out = input.map((ch) => new Float32Array(ch.length))
  for (let i = 0; i < out[0].length; i += 128)
    fx.process([source.map((ch) => ch.subarray(i, i + 128))], [out.map((ch) => ch.subarray(i, i + 128))])
  return out
}
const db = (x) => 20 * Math.log10(Math.max(1e-7, x))
const rms = (x, a, n) => {
  let s = 0
  for (let i = a; i < a + n; i++) s += x[i] * x[i]
  return Math.sqrt(s / n)
}
const cache = new Map()
function level(x, a, f, n = 4800) {
  let b = cache.get(f)
  if (!b) {
    b = Float64Array.from({ length: 2 * n }, (_, i) =>
      i % 2 ? Math.sin((Math.PI * f * (i - 1)) / hz) : Math.cos((Math.PI * f * i) / hz)
    )
    cache.set(f, b)
  }
  let s = 0,
    c = 0
  for (let i = 0; i < n; i++) {
    c += x[i + a] * b[2 * i]
    s += x[i + a] * b[2 * i + 1]
  }
  return (Math.hypot(c, s) * 2) / n
}
function analyze(ch, delay) {
  const [x, y] = ch
  const gains = tones.map((f) => db(level(x, 38400 + delay, f) / level(input[0], 38400, f)))
  const thd = probes.map((f, i) => {
    const a = 55200 + 14400 * i + delay,
      first = level(x, a, f)
    let power = 0
    for (let k = 2; k <= 10 && f * k < 24000; k++) power += level(x, a, f * k) ** 2
    return [db(first / magnitude), (100 * Math.sqrt(power)) / Math.max(first, 1e-7)]
  })
  const dyn = [102000, 105600, 108000, 117600, 120000, 122400, 135600].map((a) =>
    db(rms(x, a + delay, 960) / rms(input[0], a, 960))
  )
  const matrix = []
  for (const a of [4096, 16384])
    for (const s of [x, y]) {
      let peak = 0,
        pos = 0,
        energy = 0,
        moment = 0
      for (let i = 0; i < 12000; i++) {
        const v = s[a + delay + i]
        if (Math.abs(v) > Math.abs(peak)) {
          peak = v
          pos = i
        }
        energy += v * v
        moment += i * v * v
      }
      matrix.push([pos, peak / 0.4, db(Math.sqrt(energy) / 0.4), energy === 0 ? 0 : moment / energy])
    }
  const tail = Array.from({ length: 5 }, (_, i) => db(rms(x, 4096 + delay + i * 2400, 2400)))
  const peak = Math.max(...ch.map((s) => s.reduce((a, b) => Math.max(a, Math.abs(b)), 0)))
  if (!Number.isFinite(peak)) throw Error('bad PCM')
  const envelope = [102000, 105600, 108000, 117600, 120000, 122400, 135600].map((a) =>
    db(rms(x, a + delay + matrix[0][0], 960) / rms(input[0], a, 960))
  )
  return { gains, thd, dyn, envelope, matrix, tail, peak }
}
const result = {}
for (const { name, patch } of list) {
  if (process.argv[3] && !new RegExp(process.argv[3]).test(name)) continue
  const track = mode === 'orig' ? read('ref/' + name + '.pcm') : render(patch)
  result[name] = analyze(track, mode === 'orig' ? 255 : 0)
}
fs.writeFileSync(
  mode + '.json',
  JSON.stringify(result, (k, x) => (typeof x === 'number' ? Number(x.toFixed(6)) : x), 2)
)
console.log(mode, Object.keys(result).length)
