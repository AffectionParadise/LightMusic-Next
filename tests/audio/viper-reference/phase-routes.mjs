// Results from --sweep, --viper-space, --viper-interrupt and --viper-level.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const base = process.argv[2] || '.scratch/runs/effect-matrix'
const recovery = process.argv[3] || base
const levels = process.argv[4] || base
const data = {
  sampleRate: 48000,
  routes: [],
  switching: {},
  recovery: {},
  levels: {},
  columns: ['samplePeak', 'itu4', 'sinc16', 'rmsChangeDb', 'maxToneChangeDb', 'sideRatio', 'harmonicDelta'],
  cases: {}
}
const read = (dir, key) => JSON.parse(readFileSync(join(dir, key + '.json')))
const outputs = ['browser', 'shared', 'exclusive']
const stressLimits = new Map([
  ['intersample/gain', -0.5],
  ['intersample/linked', -6],
  ['intersample/room', -1.5]
])
for (const out of outputs) {
  const [row] = read(base, 'wav-' + out + '-sweep')
  assert.ok(row.active > 50000 && row.step < 0.022 && row.count > 4 * 48000 && row.peak < 1)
  data.switching[out] = row
}
for (const format of ['wav', 'pcm', 'hls'])
  for (const out of outputs) {
    const key = format + '-' + out
    const rows = read(base, key + '-viper-space')
    const resumed = read(recovery, key + '-interruption')
    const corrections = read(levels, key + '-viper-level')
    assert.deepEqual(
      corrections.map((r) => r.name),
      ['tag', 'track', 'album', 'restore']
    )
    for (const row of corrections) {
      const peak = Math.max(row.sample, row.itu4, row.sinc16)
      assert.ok(row.ok && peak > 0 && peak < 0.951, key + '/' + row.name)
    }
    data.levels[key] = corrections
    assert.equal(rows.length, 44, key)
    assert.equal(new Set(rows.map((x) => x.name)).size, 44)
    assert.equal(resumed.length, 3, key)
    assert.deepEqual(
      resumed.map((r) => r.name),
      ['busy', 'frozen', 'pause']
    )
    assert.ok(resumed[0].attempts >= 2, key + ' retry')
    const route = rows[0].route
    assert.match(route, out === 'browser' ? /^Web Audio$/ : /^WASAPI/)
    assert.ok(
      resumed.every(
        (x) =>
          x.ok &&
          (x.name === 'pause' ||
            (x.route === route && x.advanced > 0 && x.rms > 0.02 && x.peak <= 0.841396))
      ),
      key
    )
    data.routes.push({ key, route })
    data.recovery[key] = resumed
    for (const r of rows) {
      const { itu4, sinc16 } = r.reconstructed
      assert.ok(r.ok && r.rate === 48000 && route === r.route, key + '/' + r.name)
      assert.ok(Math.max(itu4, sinc16, r.peak) < 1 && Math.min(itu4, sinc16, r.peak) > 0)
      const limit = stressLimits.get(r.name)
      // The dense grid can find a peak between the detector's four phases.
      // Allow at most 0.05 dB of estimation error, even with AAC input.
      if (limit !== undefined)
        assert.ok(20 * Math.log10(Math.max(itu4, sinc16, r.peak)) <= limit + 0.05, key + '/' + r.name)
      const values = [r.peak, itu4, sinc16, r.db, r.response, r.side, r.harmonic]
      assert.ok(values.every(Number.isFinite))
      const entries = (data.cases[r.name] ??= [])
      entries.push(values.map((v) => +v.toFixed(7)))
    }
  }
assert.equal(Object.keys(data.cases).length, 44)
for (const name of stressLimits.keys()) assert.ok(data.cases[name], name)
for (const [name, rows] of Object.entries(data.cases)) {
  assert.equal(rows.length, 9)
  const max = (i) => Math.max(...rows.map((v) => v[i]))
  console.log(name, max(0), max(1), max(2))
}
let content = JSON.stringify({ ...data, cases: undefined }, null, 2).slice(0, -2) + ',\n  "cases": {\n'
content +=
  Object.entries(data.cases)
    .map(([key, values]) => '    ' + JSON.stringify(key) + ': ' + JSON.stringify(values))
    .join(',\n') + '\n  }\n}\n'
writeFileSync(join(base, 'phase-routes.json'), content)
