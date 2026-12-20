import { readFileSync } from 'node:fs'
export const { lyricSet, recordings } = JSON.parse(
  readFileSync(new URL('../../docs/reports/data/chorus-evaluation.json', import.meta.url), 'utf8')
)

export function interval(p) {
  return Number.isFinite(p?.start) ? [p.start, Number.isFinite(p.end) ? p.end : null] : null
}
// Work in integer milliseconds so live word sums and saved millisecond
// timestamps round identically at the half-millisecond boundary.
function medianSeconds(values) {
  const n = values.length
  if (!n) return null
  values.sort((a, b) => a - b)
  return Math.round((values[(n - 1) >> 1] + values[n >> 1]) / 2) / 1000
}
// Missing predictions remain in the denominator. Compare the same first
// occurrence at both edges. Point cues have no observable end or overlap.
export function metrics(rows, method) {
  const starts = [],
    ends = [],
    paired = []
  let references = 0,
    overlap = 0
  for (const row of rows) {
    const [start, end] = row.reference
    const hasEnd = Number.isFinite(end) && end > start
    if (hasEnd) references++
    const guess = row[method]
    if (!guess || !Number.isFinite(guess[0])) continue
    const a = Math.round(1000 * Math.abs(guess[0] - start))
    starts.push(a)
    if (!hasEnd || !Number.isFinite(guess[1]) || guess[1] <= guess[0]) continue
    const b = Math.round(1000 * Math.abs(guess[1] - end))
    ends.push(b)
    paired.push(Math.max(a, b))
    overlap +=
      Math.max(0, Math.min(guess[1], end) - Math.max(guess[0], start)) /
      (Math.max(guess[1], end) - Math.min(guess[0], start))
  }
  const hits = (values) => [1, 3, 5].map((t) => values.filter((v) => v <= t * 1000).length)
  return {
    n: rows.length,
    starts: starts.length,
    start: hits(starts),
    medianStart: medianSeconds(starts),
    endReferences: references,
    ends: ends.length,
    end: hits(ends),
    medianEnd: medianSeconds(ends),
    both: hits(paired),
    meanIoU: references ? +(overlap / references).toFixed(3) : null
  }
}
export function report(label, rows, methods) {
  if (!rows.length) return
  for (const method of methods.filter((k) => rows.some((s) => Object.hasOwn(s, k))))
    console.log(label, method, JSON.stringify(metrics(rows, method)))
  if (!process.argv.includes('--verbose') || !['chorus', 'climax', 'lyrics', 'recordings'].includes(label))
    return
  for (const { source, id, reference, previous, current, previousAudio, audio } of rows) {
    const diff = (k) =>
      !previous || !current || reference[k] == null
        ? null
        : +(Math.abs(reference[k] - current[k]) - Math.abs(reference[k] - previous[k])).toFixed(3)
    console.log(source, id, {
      reference,
      previousAudio,
      audio,
      previous,
      current,
      changeSeconds: [diff(0), diff(1)]
    })
  }
}

export const audioSet = JSON.parse(
  readFileSync(new URL('../../docs/reports/data/chorus-audio.json', import.meta.url), 'utf8')
)

export const edgeSet = JSON.parse(
  readFileSync(new URL('../../docs/reports/data/chorus-edges.json', import.meta.url), 'utf8')
)

export const returnSet = JSON.parse(
  readFileSync(new URL('../../docs/reports/data/chorus-returns.json', import.meta.url), 'utf8')
)

export const phraseSet = JSON.parse(
  readFileSync(new URL('../../docs/reports/data/chorus-phrases.json', import.meta.url), 'utf8')
)

export const timingSet = JSON.parse(
  readFileSync(new URL('../../docs/reports/data/chorus-timing.json', import.meta.url), 'utf8')
)

export const precisionSet = JSON.parse(
  readFileSync(new URL('../../docs/reports/data/chorus-precision.json', import.meta.url), 'utf8')
)
export const dynamicsSet = JSON.parse(
  readFileSync(new URL('../../docs/reports/data/chorus-dynamics.json', import.meta.url), 'utf8')
)
export const contextSet = JSON.parse(
  readFileSync(new URL('../../docs/reports/data/chorus-context.json', import.meta.url), 'utf8')
)
export function benchmarkSet() {
  if (process.argv.includes('--returns')) return returnSet
  if (process.argv.includes('--edges')) return edgeSet
  if (process.argv.includes('--previous')) return audioSet
  if (process.argv.includes('--phrases')) return phraseSet
  if (process.argv.includes('--timing')) return timingSet
  if (process.argv.includes('--precision')) return precisionSet
  if (process.argv.includes('--dynamics')) return dynamicsSet
  return contextSet
}

// Resample entire search queries, keeping the two estimators and all
// recordings obtained with the same keyword together. The interval
// describes sensitivity to this sample, not error in the annotations.
export function pairedInterval(rows, before, after) {
  const byQuery = new Map()
  for (const row of rows) {
    if (!Object.hasOwn(row, before) || !Object.hasOwn(row, after)) continue
    const key = row.query || row.source + row.id
    const group = byQuery.get(key) ?? { n: 0, delta: 0 }
    group.n++
    group.delta += metrics([row], after).both[0] - metrics([row], before).both[0]
    byQuery.set(key, group)
  }
  const groups = [...byQuery.values()]
  if (groups.length < 2) return
  let state = 17
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const points = Array.from({ length: 5000 }, () => {
    let n = 0,
      delta = 0
    for (let i = 0; i < groups.length; i++) {
      const g = groups[Math.floor(random() * groups.length)]
      n += g.n
      delta += g.delta
    }
    return (100 * delta) / n
  }).sort((x, y) => x - y)
  return { queries: groups.length, lower: +points[125].toFixed(2), upper: +points[4874].toFixed(2) }
}

// Keep point cues in the onset denominator only. KuGou marks an excerpt
// as a climax, which need not be the first performance of the refrain.
export function reportAudio(rows) {
  const comparable = rows.filter((s) => s.kind === 'chorus')
  const methods = ['previousAudio', 'audio', 'previous', 'current']
  report('chorus', comparable, ['previousLyrics', 'lyrics', ...methods])
  // An extra diagnostic only. Never replace the first prediction in
  // the primary tables with a take selected using the reference.
  if (
    process.argv.includes('--all-takes') &&
    [phraseSet, timingSet, precisionSet, dynamicsSet, contextSet].includes(benchmarkSet())
  ) {
    for (const method of methods) {
      let starts = 0,
        both = 0
      for (const row of comparable) {
        const takes = [row[method], ...(row[method + 'Returns'] ?? [])]
        const checks = takes.map((range) => metrics([{ reference: row.reference, range }], 'range'))
        starts += Number(checks.some((m) => m.start[2]))
        both += Number(checks.some((m) => m.both[2]))
      }
      console.log('all-takes-5s', method, JSON.stringify({ n: comparable.length, starts, both }))
    }
  }
  if (process.argv.includes('--changes') || process.argv.includes('--paired')) {
    // Use the same rounding, missing-value and paired-edge rules as the tables.
    for (const [before, after] of [
      ['previousAudio', 'audio'],
      ['previous', 'current']
    ]) {
      if (process.argv.includes('--paired'))
        console.log('paired-1s-pp', after, JSON.stringify(pairedInterval(comparable, before, after)))
      if (!process.argv.includes('--changes')) continue
      for (const [index, seconds] of [
        [0, 1],
        [2, 5]
      ]) {
        const gained = [],
          lost = []
        for (const row of comparable) {
          if (!Object.hasOwn(row, before) || !Object.hasOwn(row, after)) continue
          const change = metrics([row], after).both[index] - metrics([row], before).both[index]
          if (change) (change > 0 ? gained : lost).push(row.source + ' ' + row.id)
        }
        console.log('changes-' + seconds + 's', after, JSON.stringify({ gained, lost }))
      }
    }
  }
  for (const source of ['KW', 'NC', 'MG'])
    report(
      source,
      comparable.filter((s) => s.source === source),
      methods
    )
  report(
    'new-title',
    comparable.filter((s) => s.newTitle),
    methods
  )
  report(
    'new-artist',
    comparable.filter((s) => s.newArtist),
    methods
  )
  const firstPass = comparable.filter((s) => Object.hasOwn(s, 'firstAudio'))
  if (firstPass.length)
    report('first-pass', firstPass, ['previousAudio', 'firstAudio', 'previous', 'first'])
  report(
    'added',
    comparable.filter((s) => s.group !== 'baseline'),
    methods
  )
  for (const group of ['baseline', 'additional', 'review', 'check', 'recheck', 'holdout'])
    report(
      group,
      comparable.filter((s) => s.group === group),
      methods
    )
  report(
    'climax',
    rows.filter((s) => s.kind === 'climax'),
    methods
  )
}
