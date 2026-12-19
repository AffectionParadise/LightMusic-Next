import fs from 'node:fs'
import assert from 'node:assert/strict'
const read = (key) => JSON.parse(fs.readFileSync(key + '.json', 'utf8'))
const round = (x) => Number(x.toFixed(5))
const avg = (x) => x.reduce((a, b) => a + b, 0) / x.length
const mae = (x, y) => avg(x.map((n, i) => Math.abs(n - y[i])))
function compare(x, y) {
  const energy = (m) => m.matrix.map((v) => 10 ** (v[2] / 20))
  return [
    mae(x.gains, y.gains),
    mae(
      x.thd.map((v) => v[1]),
      y.thd.map((v) => v[1])
    ),
    mae(x.dyn, y.dyn),
    mae(x.envelope, y.envelope),
    mae(energy(x), energy(y)),
    mae([x.matrix[0][0], x.matrix[3][0]], [y.matrix[0][0], y.matrix[3][0]]) / 48
  ]
}
const ref = read('orig'),
  a = read('before'),
  b = read(process.argv[2] || 'after')
const expected = read('full').list.map((entry) => entry.name)
for (const data of [ref, a, b]) {
  assert.deepEqual(Object.keys(data), expected)
  if (expected.includes('tubeCheck')) assert.deepEqual(data.tube, data.tubeCheck)
}
const names = expected.filter((k) => k !== 'tubeCheck')
const groups = {}
for (const k of names) {
  const n = k.replace(/[0-9].*/, '')
  ;(groups[n] ??= []).push(k)
}
groups.total = names
const sum = (keys, d) =>
  compare(ref[names[0]], a[names[0]]).map((_, i) => round(avg(keys.map((n) => compare(ref[n], d[n])[i]))))
const summary = {}
for (const [name, keys] of Object.entries(groups)) {
  const x = sum(keys, a),
    y = sum(keys, b)
  summary[name] = { count: keys.length, before: x, after: y }
  assert.ok([...x, ...y].every(Number.isFinite))
  console.log(name, keys.length, x.map((v, i) => (v === y[i] ? v : v + '>' + y[i])).join(' '))
}
fs.writeFileSync('summary.json', JSON.stringify(summary, null, 2))
