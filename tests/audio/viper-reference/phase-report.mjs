import fs from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { measurePeaks } from './true-peak.mjs'
import { measureStress } from './phase-stress.mjs'
const sha = (b) => createHash('sha256').update(b).digest('hex')
const sum = (a) => a.reduce((s, v) => s + v, 0)
const avg = (a) => sum(a) / a.length
const db = (x) => 20 * Math.log10(Math.max(1e-10, x))
const report = {
  sampleRate: 48000,
  before: '7b42f5d',
  driver: sha(fs.readFileSync('reference.so')),
  calibration: {
    input: sha(fs.readFileSync('probe/in.pcm')),
    responses: Array.from({ length: 5 }, (_, i) => sha(fs.readFileSync('probe/ref/vhs' + i + '.pcm'))),
    model: sha(fs.readFileSync('headphoneModel.json'))
  },
  sets: {}
}
// The fit is generated in the measurement directory, while the render
// uses the model shipped by the player. Reject a stale or mismatched fit.
const shipped = new URL('../../../src/renderer/src/audio/headphoneModel.json', import.meta.url)
assert.deepEqual(JSON.parse(fs.readFileSync(shipped)), JSON.parse(fs.readFileSync('headphoneModel.json')))
function read(path, ref) {
  const raw = fs.readFileSync(path + (ref ? '.pcm' : '.f32'))
  const n = 147456
  assert.equal(raw.length, n * (ref ? 4 : 8))
  return [0, 1].map((c) =>
    Float64Array.from({ length: n }, (_, i) =>
      ref ? raw.readInt16LE(4 * i + 2 * c) / 32768 : raw.readFloatLE(4 * (c * n + i))
    )
  )
}
function arrival(ch) {
  let index = 4096
  for (let i = 4096; i < 16000; i++) if (Math.abs(ch[i]) > Math.abs(ch[index])) index = i
  const start = ch.findIndex((v) => Math.abs(v) > 1 / 32768)
  const energy = (end) => ch.subarray(4096, end).reduce((s, x) => s + x * x, 0)
  return { first: start - 4096, peak: index - 4096, prePercent: (100 * energy(index)) / energy(16000) }
}
function fields([a, b], lag) {
  let xx = 0,
    xy = 0,
    yy = 0
  for (let i = 4096 + lag; i < 100096 + lag; i++) {
    xx += a[i] * a[i]
    xy += a[i] * b[i]
    yy += b[i] * b[i]
  }
  return {
    correlation: xy / Math.sqrt(xx * yy),
    sideMidDb: db((xx + yy - 2 * xy) / (xx + yy + 2 * xy)) / 2,
    leftRightDb: db(xx / yy) / 2
  }
}
function spectrum(x, lag, tones) {
  return tones.map((hz) => {
    let a = 0,
      b = 0
    for (let k = 0; k < 4800; k++) {
      const angle = (k * Math.PI * hz) / 24000
      a += x[k + 38400 + lag] * Math.cos(angle)
      b -= x[k + 38400 + lag] * Math.sin(angle)
    }
    return [db(Math.hypot(a, b) / 2400), Math.atan2(b, a)]
  })
}
const angle = (d) => (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180) / Math.PI
function compare(ref, local, tones, a, b) {
  const reference = ref.map((x) => spectrum(x, a, tones))
  const current = local.map((x) => spectrum(x, b, tones))
  const gainDb = [],
    relativePhaseDeg = [],
    phaseDeg = [],
    levelDiffDb = []
  for (let i = 0; i < tones.length; i++) {
    const dl = current[0][i][1] - reference[0][i][1]
    const dr = current[1][i][1] - reference[1][i][1]
    const l = current[0][i][0] - reference[0][i][0],
      r = current[1][i][0] - reference[1][i][0]
    phaseDeg.push(angle(dl), angle(dr))
    relativePhaseDeg.push(angle(dl - dr))
    gainDb.push(Math.abs(l), Math.abs(r))
    levelDiffDb.push(Math.abs(l - r))
  }
  return {
    gainDb: avg(gainDb),
    phaseDeg: avg(phaseDeg),
    relativePhaseDeg: avg(relativePhaseDeg),
    levelDiffDb: avg(levelDiffDb),
    errors: { gainDb, phaseDeg, relativePhaseDeg, levelDiffDb }
  }
}
const modes = ['ref', 'before', 'after', 'matched']
for (const set of ['decay', 'right', 'main', 'verify', 'stereo']) {
  const { list, tones } = JSON.parse(fs.readFileSync(set + '/full.json'))
  const rows = {}
  report.sets[set] = { input: sha(fs.readFileSync(set + '/in.pcm')), tones, rows }
  for (const { name, patch, commands } of list) {
    const row = (rows[name] = {
      patch,
      commands,
      driverOutput: sha(fs.readFileSync(set + '/ref/' + name + '.pcm'))
    })
    let reference
    for (const mode of modes) {
      const data = read(set + '/' + mode + '/' + name, mode === 'ref')
      if (mode === 'ref') reference = data
      const s = (row[mode] = {})
      if (set === 'stereo') {
        const delay = report.sets.decay.rows[name][mode].peak
        Object.assign(s, fields(data, delay))
        const refDelay = report.sets.decay.rows[name].ref.peak
        let delta = 0,
          power = 0
        for (let j = 0; j < 2; j++)
          for (let i = 4096; i < 100096; i++) {
            const r = reference[j][i + refDelay]
            delta += (data[j][i + delay] - r) ** 2
            power += r * r
          }
        if (mode !== 'ref') s.errorDb = db(delta / power) / 2
        if (name === 'combined') s.peaks = measurePeaks(data.map((x) => x.subarray(99000, 143000)))
      } else {
        Object.assign(s, arrival(data[set === 'right' ? 1 : 0]))
        if (mode === 'matched') {
          assert.equal(s.peak, row.ref.peak, set + '/' + name)
          if (name.startsWith('vhs')) assert.equal(s.first, row.ref.first, set + '/' + name)
        }
        if (set === 'main' || set === 'verify') {
          if (mode !== 'ref') Object.assign(s, compare(reference, data, tones, row.ref.peak, s.peak))
        } else if (name.startsWith('vhs')) {
          const other = data[set === 'right' ? 0 : 1]
          s.opposite = other.reduce((a, v) => Math.max(a, Math.abs(v)), 0)
          if (mode !== 'before') assert.equal(s.opposite, 0)
        }
      }
    }
  }
}
for (const set of ['main', 'verify']) {
  const data = Object.entries(report.sets[set].rows).filter(([k]) => k.startsWith('vhs'))
  for (const k of ['gainDb', 'phaseDeg', 'relativePhaseDeg', 'levelDiffDb']) {
    const vals = data.map(([, row]) => modes.slice(1).map((m) => row[m][k]))
    console.log(set, k, ...modes.slice(1).map((_, i) => avg(vals.map((v) => v[i])).toFixed(4)))
  }
}
for (const name of ['vhs0', 'vhs1', 'vhs2', 'vhs3', 'vhs4', 'combined']) {
  const f = report.sets.stereo.rows[name]
  console.log(
    name,
    ...modes.map((v) =>
      [f[v].correlation, f[v].sideMidDb, f[v].errorDb ?? 0].map((x) => x.toFixed(3)).join('/')
    )
  )
}
for (const name of ['vhs0', 'vhs1', 'vhs2', 'vhs3', 'vhs4']) {
  for (const mode of ['after', 'matched']) {
    for (const set of ['main', 'verify']) {
      const m = report.sets[set].rows[name][mode]
      assert.ok(m.gainDb < 0.15 && m.phaseDeg < 1, set + '/' + name + ' single ear')
      assert.ok(m.relativePhaseDeg < 1 && m.levelDiffDb < 0.2, set + '/' + name + ' stereo')
    }
    const row = report.sets.stereo.rows[name]
    assert.ok(Math.abs(row[mode].sideMidDb - row.ref.sideMidDb) < 0.05 && row[mode].errorDb < -30)
  }
  for (const side of ['decay', 'right']) {
    const m = report.sets[side].rows[name]
    assert.ok(Math.abs(m.matched.prePercent - m.ref.prePercent) < 0.1)
  }
}
const combined = report.sets.stereo.rows.combined
assert.ok(combined.before.peaks.sinc16 > 1, 'missing the original intersample overload')
for (const mode of ['after', 'matched']) assert.ok(Object.values(combined[mode].peaks).every((v) => v < 1))
report.stress = measureStress()
const text = JSON.stringify(report, (_, x) => {
  if (typeof x !== 'number') return x
  assert.ok(Number.isFinite(x))
  return +x.toFixed(7)
})
fs.writeFileSync('phase.json', text)
