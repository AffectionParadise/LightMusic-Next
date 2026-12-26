import { separateSessions, type HistoryEvent } from '../shared/playHistory'
import type { ListeningLog, ListeningReport } from './listening'
import { median } from './listeningInsights'

export type PlayGroup = { name: string; ms: number; other?: boolean }
export type PlayDimension = 'source' | 'origin' | 'list'
export type PlaySample = { eligible: number; matched: number }
export type PlayBehavior = {
  whole: number
  coverage: PlaySample
  brief?: PlaySample & { seconds: number }
  restarted: PlaySample
}
export type ListeningDetails =
  | { state: 'inconsistent' | 'totals' }
  | {
      state: 'covered'
      ms: number
      count: number
      sessions: { count: number; longestMs: number; medianMs: number }
      podcastMs: number
      groups: Record<PlayDimension, PlayGroup[]>
      albumNames: PlayGroup[]
      behavior: PlayBehavior
    }

export function topGroups(map: Map<string, number>, total: number) {
  const rows: PlayGroup[] = []
  for (const [name, ms] of map) {
    const i = rows.findIndex((row) => ms > row.ms || (ms === row.ms && name < row.name))
    if (i < 0 && rows.length >= 5) continue
    rows.splice(i < 0 ? rows.length : i, 0, { name, ms })
    if (rows.length > 5) rows.pop()
  }
  const rest = total - rows.reduce((sum, row) => sum + row.ms, 0)
  if (rest > 0) rows.push({ name: '', ms: rest, other: true })
  return rows
}

// PlayHistory owns the unique, chronological event keys. Traverse the unfiltered
// rows first so an omitted play can still connect two members of one session.
export function playStatistics(skip: number) {
  let previous: HistoryEvent | undefined
  const source = new Map<string, number>()
  const origin = new Map<string, number>()
  const list = new Map<string, number>()
  const albums = new Map<string, number>()
  const tracks = new Map<string, boolean>()
  const behavior: PlayBehavior = {
    whole: 0,
    coverage: { eligible: 0, matched: 0 },
    brief: skip > 0 ? { seconds: skip, eligible: 0, matched: 0 } : undefined,
    restarted: { eligible: 0, matched: 0 }
  }
  const durations: number[] = []
  let session = 0,
    count = 0,
    ms = 0,
    podcastMs = 0,
    longestMs = 0
  function finish() {
    if (session) durations.push(session)
    longestMs = Math.max(longestMs, session)
    session = 0
  }
  function add(row: HistoryEvent, amount: number) {
    if (previous && separateSessions(row, previous)) finish()
    previous = row
    if (!amount) return
    ms += amount
    session += amount
    count++
    if (row.podcast) podcastMs += amount
    const platform = row.source || 'local'
    const entry = row.origin || ''
    const playlist = row.list || ''
    source.set(platform, (source.get(platform) ?? 0) + amount)
    origin.set(entry, (origin.get(entry) ?? 0) + amount)
    list.set(playlist, (list.get(playlist) ?? 0) + amount)
    const album = row.album.trim()
    albums.set(album, (albums.get(album) ?? 0) + amount)

    // Each retained key visits this branch once, even when it crosses midnight.
    const seen = tracks.get(row.id)
    if (seen === undefined) {
      tracks.set(row.id, false)
      behavior.restarted.eligible++
    } else if (!seen) {
      tracks.set(row.id, true)
      behavior.restarted.matched++
    }
    if (
      row.video ||
      amount !== row.ms ||
      (row.end !== 'ended' && row.end !== 'changed' && row.end !== 'stopped')
    )
      return
    behavior.whole++
    if (!(row.duration > 0)) return
    // Legacy rows restored without measured coverage have a zero sentinel.
    // A manual "finished" flag, position or playback rate is never evidence.
    if (row.covered > 0) {
      behavior.coverage.eligible++
      if (row.covered / row.duration >= 0.9) behavior.coverage.matched++
    }
    if (behavior.brief && row.duration > skip && row.start === 0) {
      behavior.brief.eligible++
      if (row.end === 'changed' && row.ms < skip * 1000) behavior.brief.matched++
    }
  }
  function result(total: number, scoped: boolean): ListeningDetails {
    if (ms > total || (scoped && ms !== total)) return { state: 'inconsistent' }
    if (!ms) return { state: 'totals' }
    finish()
    return {
      state: 'covered',
      ms,
      count,
      podcastMs,
      behavior,
      albumNames: topGroups(albums, ms),
      sessions: { count: durations.length, longestMs, medianMs: median(durations) },
      groups: { source: topGroups(source, ms), origin: topGroups(origin, ms), list: topGroups(list, ms) }
    }
  }
  return { add, result }
}

// A full report may include independent legacy totals. Check each track and
// slot so surplus credit elsewhere cannot disguise inconsistent details.
export function listeningDetails(
  report: ListeningReport,
  log: ListeningLog,
  events: readonly HistoryEvent[],
  skip: number
): ListeningDetails {
  const { start, end } = report.range
  const all = report.query.kind === 'all'
  const used = new Map<string, Map<number, number>>()
  const stats = playStatistics(skip)
  for (const row of events) {
    let amount = 0
    for (const key in row.slots) {
      const slot = +key
      if (!all && (slot < start * 4 || slot >= (end + 1) * 4)) continue
      const value = row.slots[slot]
      if (!value) continue
      let totals = used.get(row.id)
      if (!totals) used.set(row.id, (totals = new Map()))
      const sum = (totals.get(slot) ?? 0) + value
      if (sum > log.creditAt(row.id, slot)) return { state: 'inconsistent' }
      totals.set(slot, sum)
      amount += value
    }
    stats.add(row, amount)
  }
  return stats.result(report.ms, false)
}
