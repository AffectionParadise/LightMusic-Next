import fs from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const sha = (b) => createHash('sha256').update(b).digest('hex')
const db = (x) => 20 * Math.log10(Math.max(x, 1e-8))
const rms = (x, i, n) => {
  let a = 0
  for (let j = i; j < i + n; j++) a += x[j] * x[j]
  return Math.sqrt(a / n)
}
const avg = (v) => v.reduce((s, x) => s + x, 0) / v.length
const bins = new Map()
function line(x, i, f, phase = false) {
  const n = 4800
  if (!bins.has(f))
    bins.set(
      f,
      Float64Array.from({ length: n * 2 }, (_, k) =>
        Math[k % 2 ? 'sin' : 'cos']((2 * Math.PI * f * Math.floor(k / 2)) / 48000)
      )
    )
  const b = bins.get(f)
  let a = 0,
    s = 0
  for (let k = 0; k < n; k++) {
    a += b[2 * k] * x[i + k]
    s += b[2 * k + 1] * x[i + k]
  }
  return phase ? Math.atan2(-s, a) : (2 * Math.hypot(a, s)) / n
}
function harmonic(x, start, f) {
  const carrier = line(x, start, f)
  let total = 0
  for (let h = 2; h <= 10 && h * f < 24000; h++) total += line(x, start, h * f) ** 2
  return (100 * Math.sqrt(total)) / Math.max(carrier, 1e-7)
}
function pcm(buf, integer) {
  const n = buf.length / (integer ? 4 : 8)
  return [0, 1].map((c) =>
    Float32Array.from({ length: n }, (_, i) =>
      integer ? buf.readInt16LE(4 * i + 2 * c) / 32768 : buf.readFloatLE(4 * (c * n + i))
    )
  )
}
function arrival(x) {
  let index = 4096
  for (let i = index + 1; i < 16000; i++) if (Math.abs(x[i]) > Math.abs(x[index])) index = i
  return x[index] ? [index - 4096, x[index]] : null
}
function tail(x, lag) {
  // Per-window RMS after removing DC. Avoid fitting the quantization
  // floor by reporting a measured early decay interval instead of RT60.
  const start = 4096 + lag,
    levels = []
  for (let i = start; i + 4800 <= x.length; i += 4800) {
    let a = 0,
      b = 0
    for (let j = i; j < i + 4800; j++) {
      a += x[j]
      b += x[j] * x[j]
    }
    levels.push(db(Math.sqrt(Math.max(0, b / 4800 - (a / 4800) ** 2))))
  }
  const first = levels[0]
  const last = levels.findIndex((v, i) => i > 0 && v < first - 20)
  return { first, drop20ms: last < 0 ? null : last * 100, rmsDb: levels }
}
const report = {
  reference: 'ViPER4Android 2.3.4.0 NEON normal',
  sampleRate: 48000,
  baseline: 'f6d3328',
  calibration: '46d6391',
  driverSha256: sha(fs.readFileSync('reference.so')),
  sets: {}
}
const modes = ['main', 'verify', 'decay', 'right', 'steady', 'held', 'tail', 'timing', 'order']
for (const mode of modes) {
  const { list, tones, probes } = JSON.parse(fs.readFileSync(mode + '/full.json'))
  const src = fs.readFileSync(mode + '/in.pcm')
  const input = pcm(src, true)
  const tracks = {}
  report.sets[mode] = { inputSha256: sha(src), frames: input[0].length, tones, probes, tracks }
  for (const { name, patch, commands } of list) {
    const test = (tracks[name] = { patch, commands })
    const diagnostic = mode === 'order' || name === 'tubeOnly' || name === 'tubeLast'
    for (const variant of diagnostic ? ['ref'] : ['ref', 'before', 'after', 'matched']) {
      const orig = variant === 'ref'
      const raw = fs.readFileSync(mode + '/' + variant + '/' + name + (orig ? '.pcm' : '.f32'))
      if (orig) test.originalSha256 = sha(raw)
      assert.equal(raw.length, src.length * (orig ? 1 : 2))
      const samples = pcm(raw, orig),
        x = samples[mode === 'right' ? 1 : 0]
      const lag = orig || variant === 'matched' ? 255 : 128
      const result = (test[variant] = {
        peak: Math.max(...samples.map((ch) => ch.reduce((m, v) => Math.max(m, Math.abs(v)), 0)))
      })
      assert.ok(Number.isFinite(result.peak) && result.peak <= 1.000001)
      if (!['steady', 'held'].includes(mode)) result.direct = arrival(x)
      if (mode === 'main' || mode === 'verify') {
        // Align the time windows by the measured peak, including virtual
        // headphone and EQ latency. Both ears share one time origin.
        const anchor = result.direct[0]
        result.phaseDiffDeg = tones.map((f) => {
          const delta = line(samples[0], 38400 + anchor, f, true) - line(samples[1], 38400 + anchor, f, true)
          return (180 / Math.PI) * Math.atan2(Math.sin(delta), Math.cos(delta))
        })
        result.responseDb = samples.map((s) =>
          tones.map((f) => db(line(s, 38400 + anchor, f) / line(input[0], 38400, f)))
        )
        result.thdPercent = samples.map((s) =>
          probes.map((f, i) => harmonic(s, 55200 + 14400 * i + anchor, f))
        )
        result.envelopeDb = [102000, 105600, 108000, 117600, 120000, 122400, 135600].map((i) =>
          db(rms(x, i + anchor, 960) / rms(input[0], i, 960))
        )
      }
      if (mode === 'steady' || mode === 'held') {
        const start = x.length - 9600
        result.gainDb = samples.map((s) => db(line(s, start, 1000) / line(input[0], start, 1000)))
        result.thdPercent = samples.map((s) => harmonic(s, start, 1000))
      }
      if (mode === 'tail' || (mode === 'decay' && /wet|space/.test(name))) result.tail = tail(x, lag)
      if (mode === 'decay' || mode === 'right') {
        result.onsets = samples.map((ch) => {
          const first = ch.findIndex((v) => Math.abs(v) > 1 / 32768)
          return first < 0 ? null : first - 4096
        })
        if (name.startsWith('vhs')) {
          // Check a denser grid with a separate left or right impulse. Use
          // a long enough window for the reflections to decay completely.
          const grid = (report.impulseHz ??= Array.from({ length: 113 }, (_, i) => 30 * 2 ** (i / 12)))
          result.impulseDb = grid.map((hz) => {
            let real = 0, imag = 0
            const w = 2 * Math.PI * hz / 48000
            for (let i = 4096; i < 4096 + 24000; i++) {
              real += x[i] * Math.cos(w * i)
              imag += x[i] * Math.sin(w * i)
            }
            return db(Math.hypot(real, imag) / 0.75)
          })
        }
        const other = samples[mode === 'right' ? 0 : 1]
        result.oppositePeak = other.reduce((a, v) => Math.max(a, Math.abs(v)), 0)
        if (name.startsWith('vhs') && variant !== 'before') assert.equal(result.oppositePeak, 0)
      }
    }
  }
}
for (const [mode, set] of Object.entries(report.sets)) {
  for (const [key, test] of Object.entries(set.tracks)) {
    if (!test.matched?.direct) continue
    assert.equal(test.matched.direct[0], test.ref.direct[0], mode + '/' + key)
  }
}
const error = (a, b) => avg(a.flat().map((v, i) => Math.abs(v - b.flat()[i])))
for (const mode of ['main', 'verify']) {
  for (const group of ['vhs', 'room', 'tube', 'combined']) {
    const rows = Object.entries(report.sets[mode].tracks)
      .filter(([k, v]) => k.startsWith(group) && v.after)
      .map(([, v]) => v)
    for (const k of ['responseDb', 'thdPercent', 'envelopeDb']) {
      const deltas = ['before', 'after', 'matched'].map((v) =>
        avg(rows.map((t) => error(t.ref[k], t[v][k])))
      )
      console.log(mode, group, k, deltas.map((d) => d.toFixed(5)).join(' '))
    }
  }
}
for (const mode of ['decay', 'right']) {
  const rows = Object.entries(report.sets[mode].tracks).filter(([k]) => k.startsWith('vhs'))
  console.log(mode, 'impulse MAE', ...['before', 'after', 'matched'].map((k) =>
    avg(rows.map(([, x]) => error(x.ref.impulseDb, x[k].impulseDb))).toFixed(5)))
}
const text = JSON.stringify(report, (k, v) => {
  if (typeof v !== 'number') return v
  assert.ok(Number.isFinite(v))
  return +v.toFixed(7)
})
fs.writeFileSync('focus.json', text)
