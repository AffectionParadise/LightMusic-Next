// Offline check for the Windows heap-pair benchmark. Keep all attempts in
// the input so a slower clean run cannot silently be dropped from the report.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const text = readFileSync(process.argv[2], 'utf8').trim()
const { pairs, scale, confirmation = [] } = text.startsWith('{"kind"')
  ? { pairs: text.split(/\r?\n/).map(line => JSON.parse(line)) }
  : JSON.parse(text).playbackHeap
const checked = new Set()
const mib = 1024 * 1024
const stages = [
  ['start', 60], ['browse', 30], ['mini', 30], ['play', 100], ['end', 60],
  ['replay', 100], ['replayEnd', 60]
]
const sequence = stages.flatMap(([stage, end]) =>
  Array.from({ length: end / 5 }, (_, i) => [stage, 5 * (i + 1)]))
const main = row => row.memory.find(([role]) => role === 'MainRenderer')[1]
function monitored(guard) {
  assert.ok(guard.end > guard.start && guard.checks >= 2 && guard.maxGap > 0)
  assert.equal(guard.ok, guard.builds === 0 && guard.maxGap <= 3500)
  return guard.ok
}

function verifyCycle({ kind, version, attempt, guard, failed, interrupted, rows }) {
  // The candidate-only command can resume after a completed baseline.
  assert.ok(kind === 'heap-pair' || (kind === 'heap' && version === 'candidate' && checked.has('base')))
  assert.ok(!failed, 'Playback assertion failed')
  if (interrupted) assert.ok(!guard.ok && guard.builds > 0)
  if (!monitored(guard)) return false
  for (const interval of [guard.play, guard.rest, guard.replay]) assert.ok(monitored(interval))
  assert.deepEqual(rows.map(({ stage, n }) => [stage, n]), [...sequence, ['beforeGC', 1], ['afterGC', 1]])
  assert.ok(rows.every(({ time }, i) => time >= guard.start && time <= guard.end &&
    (!i || time >= rows[i - 1].time)))
  const at = (key, n) => rows.find(row => row.stage === key && row.n === n)
  const warm = at('mini', 30)
  const first = at('end', 60)
  const second = at('replayEnd', 60)
  assert.deepEqual([guard.play.start, guard.play.end, guard.rest.start, guard.rest.end,
    guard.replay.start, guard.replay.end], [warm.time, at('play', 100).time,
    at('play', 100).time, first.time, first.time, second.time])
  assert.ok(main(warm) > 0 && warm.windows >= 2)
  for (const [stage, pause] of [['play', first], ['replay', second]]) {
    assert.ok(pause.time - at(stage, 100).time >= 60000)
    assert.ok(main(pause) > 0 && pause.heap.total >= pause.heap.used && pause.heap.used > 0)
    assert.ok(pause.heap.nodes > 0)
  }
  assert.ok(rows.slice(rows.indexOf(warm)).every(row => row.windows === warm.windows))
  // Neither of the post-attachment samples participates in the comparison.
  const privateDelta = main(second) - main(first)
  const usedDelta = (second.heap.used - first.heap.used) / mib
  const totalDelta = (second.heap.total - first.heap.total) / mib
  console.log({ version, attempt, warm: main(warm), first: main(first), second: main(second),
    privateDelta, usedDelta, totalDelta })
  if (version === 'candidate') {
    assert.equal(second.heap.nodes, first.heap.nodes)
    assert.ok(Math.max(main(first), main(second)) <= main(warm) + 5, 'Paused above warm footprint')
    assert.ok(Math.abs(privateDelta) <= 10, 'Unstable private memory')
    assert.ok(Math.abs(totalDelta) <= 10, 'Unstable JS heap capacity')
    assert.ok(Math.abs(usedDelta) <= 5, 'Unstable JS heap usage')
  }
  return true
}
for (const run of pairs) {
  if (!verifyCycle(run)) continue
  assert.ok(!checked.has(run.version), 'Unexpected extra clean run')
  checked.add(run.version)
}
assert.deepEqual(checked, new Set(['base', 'candidate']))
console.log('PASS two natural pauses in each build')
for (const run of confirmation) {
  assert.equal(run.version, 'candidate')
  console.log(verifyCycle(run) ? 'PASS independent repeat' : 'Excluded independent repeat')
}

// The archived report also includes the large catalog control. Verify both
// sides of each pair in launch order before calculating nearest-rank P95.
if (scale) {
  const accepted = scale.filter(({ kind, guard, failed, ms }) => {
    assert.equal(kind, 'scale')
    assert.ok(!failed && ms.length === 3 && ms.every(n => Number.isFinite(n) && n > 0))
    return monitored(guard)
  })
  assert.equal(accepted.length, 40)
  const times = { base: [], candidate: [] }
  for (const [i, run] of accepted.entries()) {
    assert.equal(run.index, 1 + Math.floor(i / 2))
    assert.equal(run.version, ['base', 'candidate', 'candidate', 'base'][i % 4])
    times[run.version].push(run.ms)
  }
  for (const [i, metric] of ['startup', 'search', 'albums'].entries()) {
    const summarize = values => {
      const t = values.map(ms => ms[i]).sort((a, b) => a - b)
      return { median: (t[9] + t[10]) / 2, p95: t[18] }
    }
    const deltas = times.candidate.map((ms, n) => ms[i] - times.base[n][i]).sort((a, b) => a - b)
    console.log(metric, { base: summarize(times.base), candidate: summarize(times.candidate),
      faster: deltas.filter(delta => delta < 0).length, pairedMedian: (deltas[9] + deltas[10]) / 2 })
  }
}
