// Hidden, isolated local preload used exclusively by the integration test.
import { ipcRenderer } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compileFunction } from 'node:vm'
import { verified } from '../../src/services/mixCatalog'
import { predict } from '../../src/renderer/src/audio/htdemucs/worker'
import { compileStems } from '../../src/renderer/src/audio/htdemucs/filters'

const rate = 44100,
  seconds = 6.8,
  frames = Math.round(rate * seconds)
function reference(index) {
  const [drums, bass, other, voice] = [1, 2, 3, 4].map((stem) => {
    const buf = readFileSync(join(process.env.STEM_DIR, 'st' + index + '-' + stem + '.f32'))
    if (buf.length < frames * 8 || buf.length % 8) throw Error('Expected 6.8 s or more of stereo Float32LE')
    const samples = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
    if (!samples.every(Number.isFinite)) throw Error('Invalid reference')
    return samples
  })
  if ([drums, bass, other].some((x) => x.length !== voice.length) || voice.length > rate * 2 * 7)
    throw Error('Use four aligned 6.8–7 s stems per recording')
  const backing = drums.map((x, j) => x + bass[j] + other[j])
  const input = Int16Array.from(voice, (v, j) =>
    Math.max(-32768, Math.min(32767, Math.round((v + drums[j] + bass[j] + other[j]) * 16384)))
  )
  const activity = Array.from({ length: 340 }, (_, f) => {
    let v = 0,
      m = 0
    for (let j = f * 1764; j < (f + 1) * 1764; j++) {
      v += voice[j] ** 2
      m += backing[j] ** 2
    }
    return v / (v + m + 1e-7)
  })
  return { voice, backing, input, activity }
}
const db = (a, b) => 10 * Math.log10(Math.max(1e-12, a) / Math.max(1e-12, b))
// One scale factor for the stereo pair. No oracle alignment or channel permutation.
function sdr(ref, estimate) {
  let dot = 0,
    power = 0
  for (let i = 0; i < ref.length; i++) {
    dot += ref[i] * estimate[i]
    power += ref[i] ** 2
  }
  if (power < 1e-7) throw Error('Silent reference')
  const k = dot / power
  let noise = 0
  for (let i = 0; i < ref.length; i++) noise += (estimate[i] - k * ref[i]) ** 2
  return db(k * k * power, noise)
}
// Remove the component already explained by the target before projecting
// the estimate onto the interfering source. This measures coherent bleed,
// not distortion or all interference remaining in a time-frequency bin.
function leakage(ref, other, estimate) {
  let rr = 0,
    oo = 0,
    ro = 0,
    yr = 0,
    yo = 0
  for (let i = 0; i < ref.length; i++) {
    const r = ref[i],
      o = other[i],
      y = estimate[i]
    rr += r * r
    oo += o * o
    ro += r * o
    yr += y * r
    yo += y * o
  }
  const residual = oo - (ro * ro) / rr
  if (!(residual > 1e-7)) throw Error('References are not independent')
  const cross = yo - (yr * ro) / rr
  return db((cross * cross) / residual, (yr * yr) / rr)
}
function energy(Mixer, input, neural, side, conflicts) {
  const proc = new Mixer({
    processorOptions: {
      neural,
      stems: ['0--------', '0--------'],
      side,
      seconds,
      pivot: 0.5,
      bass: true,
      lead: 0
    }
  })
  const channels = [0, 1].map((c) => Float32Array.from({ length: frames }, (_, j) => input[2 * j + c]))
  const out = [new Float32Array(128), new Float32Array(128)]
  let power = 0
  for (let j = 0; j < frames; j += 128) {
    proc.process([channels.map((x) => x.subarray(j, j + 128))], [out], { progress: [j / frames] })
    for (let q = 0; q < 128; q++) {
      const f = Math.floor((j + q) / 882)
      if (side ? f < 50 || f >= 145 : f < 195 || f >= 290) continue
      if (conflicts[f]) power += out[0][q] ** 2 + out[1][q] ** 2
    }
  }
  return power
}

async function measure() {
  let Mixer
  compileFunction(readFileSync(process.env.STEM_WORKLET, 'utf8'), [
    'sampleRate',
    'AudioWorkletProcessor',
    'registerProcessor'
  ])(
    rate,
    class {
      port = {}
    },
    (_, ctor) => {
      Mixer = ctor
    }
  )
  const weights = await verified(process.env.LIGHTMUSIC_TEST_MIX_DIR, 4)
  const results = []
  const total = [0, 0, 0, 0]
  for (let i = 0; i < Number(process.env.STEM_COUNT); i += 2) {
    const refs = [reference(i), reference(i + 1)]
    const req = {
      weights,
      pcm: refs.map((r) => r.input),
      plan: { seconds, rate: 1, pivot: 0.5, lead: 0 },
      sampleRate: rate,
      bass: true,
      vocals: true
    }
    const estimates = await predict(req)
    const wet = compileStems(req, estimates),
      dry = compileStems({ ...req, vocals: false }, estimates)
    // Hold the masks fixed and process each independent source separately.
    // Only score 20 ms frames with vocals in both ground truth recordings.
    const conflicts = refs[0].activity.map((v, f) => Math.min(v, refs[1].activity[f]) >= 0.12)
    for (let side = 0; side < 2; side++) {
      const { voice, backing } = refs[side],
        stems = estimates[side]
      const values = [voice, backing].flatMap((source) =>
        [dry, wet].map((bank) => energy(Mixer, source, bank[side], side, conflicts))
      )
      values.forEach((x, j) => {
        total[j] += x
      })
      const vocal = voice.map((_, j) => stems[3][j % 2][j >> 1])
      const music = backing.map(
        (_, j) => stems[0][j % 2][j >> 1] + stems[1][j % 2][j >> 1] + stems[2][j % 2][j >> 1]
      )
      const si = [sdr(voice, vocal), sdr(backing, music)]
      const bleed = [leakage(voice, backing, vocal), leakage(backing, voice, music)]
      if (![...si, ...bleed, ...values].every(Number.isFinite)) throw Error('Invalid output')
      results.push({ si, bleed, values })
    }
  }
  if (!total[0] || !total[2]) throw Error('No overlapping reference vocals or backing')
  const median = (k, key = 'si') => {
    const v = results.map((x) => x[key][k]).sort((a, b) => a - b)
    return (v[v.length / 2 - 1] + v[v.length / 2]) / 2
  }
  return {
    medianSiSdr: [median(0), median(1)],
    medianBleedDb: [median(0, 'bleed'), median(1, 'bleed')],
    duckDb: [db(total[1], total[0]), db(total[3], total[2])],
    results
  }
}
measure().then(
  (data) => ipcRenderer.send('quality', data),
  (e) => ipcRenderer.send('quality', { error: String(e) })
)
