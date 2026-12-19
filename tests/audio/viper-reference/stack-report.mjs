// Run inside a fresh stack-setup directory, after all reference and local renders.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { measurePeaks } from './true-peak.mjs'
const sha = (b) => createHash('sha256').update(b).digest('hex')
const data = {
  sampleRate: 48000,
  baseline: '847e245',
  driver: sha(fs.readFileSync('reference.so')),
  sets: {}
}
const modes = ['ref', 'before', 'after', 'matched']
const frames = 147456
const onset = 4096
function load(file, ref) {
  const b = fs.readFileSync(file)
  assert.equal(b.length, frames * (ref ? 4 : 8))
  const channels = [0, 1].map((c) =>
    Float64Array.from({ length: frames }, (_, i) =>
      ref ? b.readInt16LE(4 * i + 2 * c) / 32768 : b.readFloatLE(4 * (frames * c + i))
    )
  )
  return { channels, hash: sha(b) }
}
function compare(ref, out) {
  let xx = 0,
    xy = 0,
    yy = 0,
    err = 0,
    mean = 0
  const time = []
  for (let i = onset; i < onset + 96000; i += 2400) {
    let x2 = 0,
      y2 = 0,
      e2 = 0
    for (let c = 0; c < 2; c++)
      for (let j = i; j < i + 2400; j++) {
        const x = ref[c][j],
          y = out[c][j],
          delta = y - x
        x2 += x * x
        y2 += y * y
        xy += x * y
        e2 += delta * delta
        mean += delta
      }
    xx += x2
    yy += y2
    err += e2
    time.push({
      absoluteRms: Math.sqrt(e2 / 4800),
      refRms: Math.sqrt(x2 / 4800),
      localRms: Math.sqrt(y2 / 4800)
    })
  }
  return {
    residualDb: 10 * Math.log10(err / xx),
    levelDb: 10 * Math.log10(yy / xx),
    correlation: xy / Math.sqrt(xx * yy),
    biasLsb: (mean * 32768) / 192000,
    rmsLsb: 32768 * Math.sqrt(err / 192000),
    time
  }
}
for (const name of ['hit', 'tones', 'moving']) {
  const dir = 'mix-' + name
  const { list, tones } = JSON.parse(fs.readFileSync(dir + '/full.json'))
  assert.equal(list.length, 13)
  assert.equal(new Set(list.map((row) => row.name)).size, 13)
  const rows = {}
  data.sets[name] = {
    input: sha(fs.readFileSync(dir + '/in.pcm')),
    tones: name === 'tones' ? tones : undefined,
    rows
  }
  for (const { name: key, commands, patch } of list) {
    const row = (rows[key] = { commands, patch })
    let ref
    for (const mode of modes) {
      const original = mode === 'ref'
      const { channels, hash } = load(dir + '/' + mode + '/' + key + (original ? '.pcm' : '.f32'), original)
      let lag
      if (name === 'hit') {
        const x = channels[0]
        lag = x.reduce((pos, v, j) => (Math.abs(v) > Math.abs(x[pos]) ? j : pos), 0) - onset
        if (mode === 'matched') assert.equal(lag, row.ref.lag, key)
      } else {
        const earlier = data.sets.hit.rows[key]
        assert.deepEqual(commands, earlier.commands)
        assert.deepEqual(patch, earlier.patch)
        lag = earlier[mode].lag
      }
      assert.ok(lag >= 0 && lag < 8192)
      const aligned = channels.map((ch) => ch.subarray(lag))
      if (original) ref = aligned
      const m = (row[mode] = { hash, lag })
      if (!original) Object.assign(m, compare(ref, aligned))
      if (name === 'moving') {
        m.peaks = measurePeaks(channels)
        if (!original) assert.ok(Math.max(...Object.values(m.peaks)) < 1, key)
      }
    }
    const delta = row.after.residualDb - row.before.residualDb
    if (name === 'moving' && /^stack[0-4]$/.test(key)) assert.ok(delta < -1, key)
    if (name !== 'moving') assert.ok(Math.abs(delta) < 1e-5, 'unlimited signal changed: ' + key)
    console.log(name, key, ...modes.slice(1).map((m) => row[m].residualDb.toFixed(2)))
  }
}
fs.writeFileSync(
  'mix.json',
  JSON.stringify(data, (_, v) => {
    if (typeof v !== 'number') return v
    assert.ok(Number.isFinite(v))
    return +v.toFixed(9)
  })
)
