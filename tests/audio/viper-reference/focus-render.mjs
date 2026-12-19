import fs from 'node:fs'
import { compileFunction } from 'node:vm'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const { list } = JSON.parse(fs.readFileSync('full.json'))
const mode = process.argv[2]
if (!['before', 'after', 'matched'].includes(mode)) throw Error('Choose before, after or matched')
const hz = 48000
const read = (path) => {
  const buf = fs.readFileSync(path),
    x = new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2)
  if (x.length !== 147456 * 2 && x.length !== 576000 * 2) throw Error('incomplete capture')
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
  const fx = new Processor({ processorOptions: { lookahead: true } })
  const p = {
    ...viperDefaults,
    viperReference: true,
    viperLatency: mode === 'matched',
    mono: false,
    viperEnabled: true,
    viperBass: 0,
    viperClarity: 0,
    viperTrim: 0,
    ...patch
  }
  const plan = viperPlan(p, hz)
  fx.port.onmessage({ data: { viper: plan, reset: true, limiter: false } })
  const source = input
  const out = input.map((ch) => new Float32Array(ch.length))
  for (let i = 0; i < out[0].length; i += 128)
    fx.process([source.map((ch) => ch.subarray(i, i + 128))], [out.map((ch) => ch.subarray(i, i + 128))])
  return out
}

fs.mkdirSync(mode, { recursive: true })
for (const { name, patch } of list) {
  if (process.argv[3] && !new RegExp(process.argv[3]).test(name)) continue
  const channels = render(patch)
  if (channels.some((ch) => ch.some((v) => !Number.isFinite(v) || Math.abs(v) > 1.000001)))
    throw Error('Invalid samples: ' + name)
  fs.writeFileSync(mode + '/' + name + '.f32', Buffer.concat(channels.map((x) => Buffer.from(x.buffer))))
}
