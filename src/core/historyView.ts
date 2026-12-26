import type { Track } from '../shared/model'
import { canResume, completion, separateSessions, statusOf, type HistoryEvent as Row } from '../shared/playHistory'
import { bounds, dayDate, localDay, type Query, type Span } from './listeningRange'
import { labelForDay, type Breakdown } from './listening'
import type { HistoryScope } from '../shared/playHistory'

export type HistoryDrill = {
  range: Query
  sessions?: boolean
  source?: string
  origin?: string
  kind?: 'podcast'
  weekday?: string
  track?: string
  artist?: string
  period?: string
  segment?: { by: Breakdown['by']; label: number; span: Span }
  scope?: HistoryScope
  total?: number
}
export type ReportSelection = { scope: HistoryScope; label: string }
export type HistoryRow = Row & { contribution?: number; reportDay?: number; includedSlots?: number[] }
export const displayMs = (e: HistoryRow) => e.contribution ?? e.ms

function matchesWeekday(day: number, filter: string) {
  if (day < 0) return false
  const weekday = (day + 4) % 7
  return filter === 'weekend'
    ? weekday === 0 || weekday === 6
    : filter === 'weekdays'
      ? weekday > 0 && weekday < 6
      : weekday === Number(filter)
}

// Report queries use credited local time, even when playback began on a different day.
function reportMatcher(f: HistoryFilter) {
  const span = bounds(f.range)
  const { segment, scope } = f
  const keys = scope && new Set(scope.keys),
    allowed = scope?.slots && new Set(scope.slots)
  return (e: Row): HistoryRow | undefined => {
    if (keys && !keys.has(e.key)) return
    let contribution = 0,
      reportDay = Infinity
    const includedSlots: number[] = []
    for (const [key, ms] of Object.entries(e.slots)) {
      const slot = +key,
        day = Math.floor(slot / 4),
        period = slot % 4
      if (allowed && !allowed.has(slot)) continue
      if (f.range.kind !== 'all' && (day < span.start || day > span.end)) continue
      if (f.weekday && !matchesWeekday(day, f.weekday)) continue
      if (f.period && period !== Number(f.period)) continue
      if (
        segment &&
        (segment.by === 'hour' ? period : labelForDay(segment.span, segment.by, day)) !== segment.label
      )
        continue
      contribution += ms
      reportDay = Math.min(reportDay, day)
      includedSlots.push(slot)
    }
    if (contribution && (!f.listened || contribution >= Number(f.listened) * 1000))
      return { ...e, contribution, reportDay, includedSlots }
  }
}

// Reuse the report's credited slots. A history date is a start date, while a report
// date can exclude part of a play that crossed a calendar or six-hour boundary.
export function historySummary(rows: HistoryRow[], range: Query) {
  const span = range.kind === 'all' ? undefined : bounds(range)
  const periods = [0, 0, 0, 0]
  let ms = 0,
    credited = 0
  const tracks = new Set<string>()
  for (const row of rows) {
    tracks.add(row.id)
    ms += displayMs(row)
    for (const key in row.slots) {
      const slot = +key
      if (row.includedSlots && !row.includedSlots.includes(slot)) continue
      if (span && (slot < span.start * 4 || slot >= (span.end + 1) * 4)) continue
      const value = row.slots[slot]
      periods[slot % 4] += value
      credited += value
    }
  }
  return { ms, credited, periods, tracks: tracks.size }
}

export function scopeOf(rows: HistoryRow[], period?: number, range?: Query): HistoryScope | undefined {
  const keys = new Set<string>(),
    slots = new Set<number>()
  const span = range && range.kind !== 'all' ? bounds(range) : undefined
  let clipped = period !== undefined
  for (const e of rows) {
    if (!e.started) continue
    if (e.includedSlots) clipped = true
    for (const k in e.slots) {
      const slot = +k
      if (!e.slots[slot] || (e.includedSlots && !e.includedSlots.includes(slot))) continue
      if (
        period !== undefined &&
        (slot % 4 !== period || (span && (slot < span.start * 4 || slot >= (span.end + 1) * 4)))
      )
        continue
      keys.add(e.key)
      if (e.includedSlots || period !== undefined) slots.add(slot)
      else break
    }
  }
  if (!keys.size) return
  return { keys: [...keys], ...(clipped ? { slots: [...slots] } : {}) }
}
export function historyDrillFilter(input: HistoryDrill): HistoryFilter {
  const { total, ...fields } = input
  return { ...defaultHistory(), view: 'timeline', ...fields, reportOnly: true, expectedMs: total }
}

export type HistoryFilter = {
  view: 'recent' | 'timeline' | 'resume'
  range: Query
  sort: 'latest' | 'count' | 'time' | 'progress'
  search: string
  track?: string
  artist?: string
  source?: string
  status?: string
  access?: string
  favorite?: string
  sessions?: boolean
  scope?: HistoryScope
  segment?: HistoryDrill['segment']
  expectedMs?: number
  period?: string
  weekday?: string
  frequency?: string
  listened?: string
  coverage?: string
  credit?: string
  quality?: string
  duration?: string
  kind?: string
  origin?: string
  discover?: 'year' | 'again' | 'session'
  reportOnly?: boolean
}
export const defaultHistory = (): HistoryFilter => ({
  view: 'recent',
  range: { kind: 'all' },
  sort: 'latest',
  search: ''
})
export const dayOf = (e: Row) => (e.started ? localDay(new Date(e.started)) : -1)
// Pages arrive newest first. Process each once, including a session spanning a page boundary.
export function createHistoryIndex(today: number) {
  const events: Row[] = [],
    year: Row[] = [],
    session: Row[] = [],
    dates: number[] = [],
    periods: number[] = []
  let descending = true
  const byTrack = new Map<string, Row[]>(),
    stats = new Map<string, { count: number; ms: number }>()
  const years = new Set<number>(),
    distinct = new Set<string>(),
    again = new Set<string>()
  const days = Array<number>(7).fill(0)
  const sessionKeys = new Map<string, string>(),
    ordinal = new Map<string, number>()
  const date = dayDate(today)
  const sources = new Set<string>(),
    origins = new Set<string>(),
    qualities = new Set<string>()
  let plays = 0,
    sessionStart = 0
  function finishSession() {
    if (sessionStart === events.length) return
    const key = 's' + events.at(-1)!.key
    for (let i = sessionStart; i < events.length; i++) {
      sessionKeys.set(events[i].key, key)
      if (!sessionStart) session.push(events[i])
    }
    sessionStart = events.length
  }
  function append(page: Row[]) {
    for (const row of page) {
      const prev = events.at(-1)
      if (prev && separateSessions(prev, row)) finishSession()
      ordinal.set(row.key, events.length)
      events.push(row)
      const d = new Date(row.started),
        day = localDay(d)
      if (dates.length && day > dates[dates.length - 1]) descending = false
      dates.push(day)
      periods.push(Math.floor(d.getHours() / 6))
      years.add(d.getFullYear())
      if (day < today && d.getMonth() === date.getUTCMonth() && d.getDate() === date.getUTCDate())
        year.push(row)
      if (day >= today - 6 && day <= today) {
        plays++
        distinct.add(row.id)
      }
      for (const key in row.slots) {
        const i = Math.floor(+key / 4) - today + 6
        if (i >= 0 && i < 7) days[i] += row.slots[+key]
      }
      sources.add(row.source || 'local')
      if (row.origin) origins.add(row.origin)
      if (row.quality) qualities.add(row.quality)
      const group = byTrack.get(row.id)
      if (group) {
        group.push(row)
        const totals = stats.get(row.id)!
        totals.ms += row.ms
        totals.count++
        if (totals.count === 2 && dayOf(group[0]) <= today - 30) again.add(row.id)
      } else {
        byTrack.set(row.id, [row])
        stats.set(row.id, { count: 1, ms: row.ms })
      }
    }
  }
  function finish() {
    finishSession()
    return {
      events,
      byTrack,
      dates,
      periods,
      descending,
      ordinal,
      days,
      stats,
      distinct: distinct.size,
      plays,
      year,
      again,
      session,
      sessionKeys,
      years: [...years].sort((a, b) => b - a),
      sources,
      origins,
      qualities
    }
  }
  return { append, finish }
}

export function historyView(
  index: ReturnType<ReturnType<typeof createHistoryIndex>['finish']>,
  history: string[],
  positions: Record<string, number>,
  tracks: Record<string, Track>,
  early?: string[],
  partial = false
) {
  const { byTrack, events } = index
  const recent: Row[] = [],
    legacy: Row[] = [],
    resume: Row[] = []
  const undated = (id: string): Row => {
    const t = tracks[id]
    return {
      key: 'l:' + id,
      id,
      title: t?.title || '',
      artist: t?.artist || '',
      album: t?.album || '',
      source: t?.source || '',
      video: t?.video,
      quality: t?.lastQuality || t?.format,
      started: 0,
      updated: 0,
      start: 0,
      position: positions[id] || 0,
      duration: t?.duration || 0,
      ms: 0,
      covered: 0,
      slots: {},
      end: 'interrupted'
    }
  }
  for (const id of history) {
    const latest = byTrack.get(id)?.[0]
    if (latest) recent.push(latest)
    else if (!partial) {
      const e = undated(id)
      if (!early) legacy.push(e)
      recent.push(e)
    }
  }
  if (!partial && early) for (const id of early) legacy.push(undated(id))
  for (const rows of byTrack.values()) {
    const e = rows[0]
    if (canResume(e) && e.end !== 'ended') resume.push(e)
  }
  for (const id of Object.keys(positions)) {
    if (byTrack.has(id)) continue
    const e = undated(id)
    if (canResume(e)) resume.push(e)
  }

  const source = new Set(index.sources),
    quality = new Set(index.qualities)
  for (const e of [...legacy, ...resume]) {
    source.add(e.source || 'local')
    if (e.quality) quality.add(e.quality)
  }
  const options = {
    source: [...source].sort(),
    quality: [...quality].sort(),
    origin: [...index.origins].sort()
  }
  return { ...index, options, recent, resume, timeline: legacy.length ? events.concat(legacy) : events }
}
export function historyIndex(
  events: Row[],
  history: string[],
  positions: Record<string, number>,
  tracks: Record<string, Track>,
  today: number,
  early?: string[]
) {
  const index = createHistoryIndex(today)
  index.append(events)
  return historyView(index.finish(), history, positions, tracks, early)
}
export type HistoryIndex = ReturnType<typeof historyIndex>
// Calendar dates are newest-first unless the clock moved backwards during recording.
// Only ordinary timeline ranges can be bounded this way. Report slots can cross midnight.
function firstBefore(dates: number[], day: number) {
  let lo = 0,
    hi = dates.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (dates[mid] >= day) lo = mid + 1
    else hi = mid
  }
  return lo
}
export function historyResults(
  data: HistoryIndex,
  f: HistoryFilter,
  liked: Set<string>,
  playable: (r: Row) => boolean,
  skip: number,
  showSkips: boolean,
  matches?: Set<string>
) {
  const { start, end } = bounds(f.range)
  const source =
    f.discover === 'session'
      ? data.session
      : f.discover === 'year'
        ? data.year
        : f.discover === 'again'
          ? [...data.again].map((id) => data.byTrack.get(id)![0])
          : data[f.view]
  const match = f.reportOnly ? reportMatcher(f) : undefined
  const timeline = source === data.timeline
  const bounded = timeline && !match && f.range.kind !== 'all' && data.descending
  const begin = bounded ? firstBefore(data.dates, end + 1) : 0
  const limit = bounded ? firstBefore(data.dates, start) : source.length
  if (
    !match &&
    !matches &&
    showSkips &&
    (f.range.kind === 'all' || bounded) &&
    f.sort === 'latest' &&
    !(
      f.track ||
      f.artist ||
      f.source ||
      f.origin ||
      f.quality ||
      f.status ||
      f.kind ||
      f.access ||
      f.favorite ||
      f.period ||
      f.weekday ||
      f.duration ||
      f.frequency ||
      f.listened ||
      f.coverage ||
      f.credit
    )
  )
    return (bounded ? source.slice(begin, limit) : source) as HistoryRow[]
  const artist = f.artist?.trim().toLowerCase()
  const minMs = Number(f.listened) * 1000
  const test = (e: Row, i: number) => {
    if (matches && !matches.has(e.key)) return false
    if (f.track && e.id !== f.track) return false
    const credit = f.reportOnly ? (e.reportArtist ?? e.artist) : e.artist
    if (f.artist && credit.trim().toLowerCase() !== artist) return false
    if (!match && ((!bounded && f.range.kind !== 'all') || f.weekday)) {
      const day = data.dates[timeline ? i : (data.ordinal.get(e.key) ?? -1)] ?? -1
      if (f.range.kind !== 'all' && (day < start || day > end)) return false
      if (f.weekday && !matchesWeekday(day, f.weekday)) return false
    }
    if (
      (f.source && f.source !== (e.source || 'local')) ||
      (f.quality && e.quality !== f.quality) ||
      (f.origin && f.origin !== e.origin)
    )
      return false
    if (f.status || (!showSkips && !match)) {
      const status = e.started ? statusOf(e, skip) : 'early'
      if (f.status ? status !== f.status : status === 'skipped') return false
    }
    if (f.kind && f.kind !== (e.video ? 'video' : e.podcast ? 'podcast' : 'audio')) return false
    if (
      ((f.access === 'liked' || f.favorite === 'liked') && !liked.has(e.id)) ||
      (f.favorite === 'unliked' && liked.has(e.id)) ||
      (f.access === 'missing' && playable(e)) ||
      (f.access === 'ready' && !playable(e))
    )
      return false
    if (
      !match &&
      f.period &&
      data.periods[timeline ? i : (data.ordinal.get(e.key) ?? -1)] !== Number(f.period)
    )
      return false
    if (
      f.duration &&
      (!e.duration || f.duration !== (e.duration < 300 ? 'short' : e.duration < 1200 ? 'mid' : 'long'))
    )
      return false
    if (f.listened && !match && (!e.started || e.ms < minMs)) return false
    if (f.coverage) {
      if (!e.started || !e.duration) return false
      const value = completion(e)
      if (f.coverage !== (value < 0.3 ? 'low' : value < 0.9 ? 'mid' : 'high')) return false
    }
    if (f.credit && (f.credit === 'yes') !== !!Object.keys(e.slots).length) return false
    if (!f.frequency) return true
    const n = data.stats.get(e.id)?.count || 0
    return f.frequency === 'once' ? n === 1 : n >= Number(f.frequency)
  }
  const results: HistoryRow[] = []
  for (let i = begin; i < limit; i++) {
    const e = source[i]
    if (!test(e, i)) continue
    const row = match ? match(e) : e
    if (row) results.push(row)
  }
  if (f.view !== 'timeline' && f.sort !== 'latest') {
    const score = (e: Row) =>
      f.sort === 'progress'
        ? f.view === 'resume'
          ? e.position / e.duration
          : completion(e)
        : data.stats.get(e.id)?.[f.sort === 'time' ? 'ms' : 'count'] || 0
    results.sort((a, b) => score(b) - score(a))
  }
  return results
}

export type Line = {
  key: string
  day?: number
  rows: HistoryRow[]
  ms?: number
  group?: string
  session?: boolean
  credited?: boolean
}
export function historyLines(
  rows: HistoryRow[],
  timeline: boolean,
  folded: Set<string>,
  gather: boolean,
  sessions?: Map<string, string>,
  ordinal?: Map<string, number>,
  dates?: number[]
) {
  const lines: Line[] = []
  if (!timeline) return rows.map((e) => ({ key: e.key, rows: [e] }) as Line)
  let heading: Line | undefined, group: Line | undefined
  for (const row of rows) {
    const day = row.reportDay ?? (dates && ordinal ? (dates[ordinal.get(row.key) ?? -1] ?? -1) : dayOf(row))
    const session = sessions?.get(row.key)
    const key = session ?? 'd' + day
    if (heading?.key !== key) {
      heading = { key, day, rows: [], ms: 0, session: !!session }
      lines.push(heading)
      group = undefined
    }
    heading.rows.push(row)
    heading.ms = (heading.ms || 0) + displayMs(row)
    if (!heading.credited && Object.keys(row.slots).length) heading.credited = true
    if (folded.has(heading.key)) continue
    if (
      gather &&
      row.started &&
      group?.rows[0].id === row.id &&
      (!ordinal || ordinal.get(row.key) === 1 + (ordinal.get(group.rows.at(-1)!.key) ?? -2)) &&
      group.rows.at(-1)!.started - row.updated <= 1800000
    ) {
      group.rows.push(row)
      group.group = 'r' + group.rows[0].key
      if (folded.has(group.group)) lines.push({ key: row.key, rows: [row] })
    } else {
      group = { key: row.key, rows: [row] }
      lines.push(group)
    }
  }
  return lines
}
