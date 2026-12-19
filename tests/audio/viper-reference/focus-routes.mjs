// Run from the project root after the nine --viper-focus cases and the
// three WAV sweeps. The optional argument points to an isolated test run.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2] ?? '.scratch/runs/effect-matrix'
const read = (name) => JSON.parse(readFileSync(join(root, name + '.json'), 'utf8'))
const round = (n) => {
  assert.ok(Number.isFinite(n))
  return Number(n.toFixed(6)) || 0
}
const modes = ['browser', 'shared', 'exclusive']
const routes = []
const transitions = {}
const measurements = {}
const cases = {}
for (const mode of modes) {
  const [t] = read('wav-' + mode + '-sweep')
  assert.ok(t.step < 0.022 && t.active > 50000 && t.peak < 1 && t.count > 48000 * 4)
  transitions[mode] = { ...t, step: round(t.step), peak: round(t.peak) }
}
for (const input of ['wav', 'pcm', 'hls']) {
  for (const mode of modes) {
    const id = input + '-' + mode
    const rows = read(id + '-viper-focus')
    assert.equal(rows.length, 41, id)
    assert.equal(new Set(rows.map((x) => x.name)).size, rows.length)
    const output = rows[0].route
    assert.match(output, mode === 'browser' ? /^Web Audio$/ : /^WASAPI/)
    routes.push(id)
    measurements[id] = { output, passed: rows.length }
    for (const { name, ok, rate, route, peak, db, response, side, harmonic } of rows) {
      const key = id + '/' + name
      assert.ok(ok && rate === 48000 && route === output, key)
      assert.ok(peak > 0 && peak < 1, key)
      if (name.startsWith('room/')) assert.ok(peak <= 0.944061, key)
      if (name.startsWith('stack/') || name === 'viper/dual reverb') assert.ok(peak <= 0.841396, key)
      if (name === 'stack/lower ceiling') assert.ok(peak <= 0.501188, key)
      const row = (cases[name] ??= [])
      row.push([peak, db, response, side, harmonic].map(round))
    }
  }
}
assert.equal(Object.keys(cases).length, 41)
assert.ok(Object.values(cases).every((x) => x.length === routes.length))
const meta = {
  calibration: '46d6391',
  transitions,
  sampleRate: 48000,
  routes,
  measurements,
  columns: [
    'absoluteSamplePeak', 'rmsChangeDb', 'maxToneChangeDb', 'sideRmsRatio', '10400HzAmplitudeChange'
  ]
}
let lines = JSON.stringify(meta, null, 2).slice(0, -2) + ',\n  "cases": {\n'
lines += Object.entries(cases)
  .map(([k, v]) => '    ' + JSON.stringify(k) + ': ' + JSON.stringify(v))
  .join(',\n') + '\n  }\n}\n'
assert.deepEqual(JSON.parse(lines), { ...meta, cases })
writeFileSync(join(root, 'focus-routes.json'), lines)
for (const [key, rows] of Object.entries(cases)) {
  const gain = rows.map((x) => x[1])
  console.log(key, Math.min(...gain), Math.max(...gain), Math.max(...rows.map((x) => x[0])))
}
console.log('Largest switching step', Math.max(...Object.values(transitions).map((t) => t.step)))
