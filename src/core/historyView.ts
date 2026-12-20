import type { Track } from '../shared/model'
import { canResume, completion, statusOf, type HistoryEvent as Row } from '../shared/playHistory'
import { bounds, isoDay, localDay, type Query, type Span } from './listeningRange'
import { labelForDay, type Breakdown } from './listening'
import type { HistoryScope } from '../shared/playHistory'

export type HistoryDrill = {
  range: Query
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
    if (contribution) return { ...e, contribution, reportDay, includedSlots }
  }
}

export function scopeOf(rows: HistoryRow[]): HistoryScope | undefined {
  const keys = new Set<string>(),
    slots = new Set<number>()
  let clipped = false
  for (const e of rows) {
    if (!e.started || !Object.keys(e.slots).length) continue
    keys.add(e.key)
    if (e.includedSlots) {
      clipped = true
      for (const slot of e.includedSlots) slots.add(slot)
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
  frequency?: string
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
export function historyIndex(
  events: Row[],
  history: string[],
  positions: Record<string, number>,
  tracks: Record<string, Track>,
  today: number,
  early?: string[]
) {
  const byTrack = new Map<string, Row[]>()
  const recent: Row[] = [],
    legacy: Row[] = [],
    resume: Row[] = []
  const days = Array<number>(7).fill(0)
  const distinct = new Set<string>(),
    years = new Set<number>()
  let plays = 0
  for (const e of events) {
    const group = byTrack.get(e.id)
    if (group) group.push(e)
    else byTrack.set(e.id, [e])
    const date = new Date(e.started),
      day = localDay(date)
    years.add(date.getFullYear())
    if (day >= today - 6 && day <= today) {
      plays++
      distinct.add(e.id)
    }
    for (const [key, ms] of Object.entries(e.slots)) {
      const i = Math.floor(+key / 4) - today + 6
      if (i >= 0 && i < 7) days[i] += ms
    }
  }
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
    else {
      const e = undated(id)
      if (!early) legacy.push(e)
      recent.push(e)
    }
  }
  if (early) for (const id of early) legacy.push(undated(id))
  for (const rows of byTrack.values()) {
    const e = rows[0]
    if (canResume(e) && e.end !== 'ended') resume.push(e)
  }
  for (const id of Object.keys(positions)) {
    if (byTrack.has(id)) continue
    const e = undated(id)
    if (canResume(e)) resume.push(e)
  }
  const timeline = [...events, ...legacy]
  const stats = new Map(
    [...byTrack].map(([id, rows]) => [id, { count: rows.length, ms: rows.reduce((n, e) => n + e.ms, 0) }])
  )
  const again = new Set(
    [...byTrack].filter(([, rows]) => rows.length >= 2 && dayOf(rows[0]) <= today - 30).map(([id]) => id)
  )
  const anniversary = isoDay(today).slice(5)
  const year = events.filter((e) => dayOf(e) < today && isoDay(dayOf(e)).slice(5) === anniversary)
  // Build session identity before filtering. A search cannot join two unrelated listens.
  const sessionKeys = new Map<string, string>()
  const ordinal = new Map<string, number>()
  let next: Row | undefined,
    sessionKey = ''
  for (let i = events.length - 1; i >= 0; i--) {
    const row = events[i]
    if (!next || row.started - next.updated > 30 * 60 * 1000 || row.started < next.started)
      sessionKey = 's' + row.key
    sessionKeys.set(row.key, sessionKey)
    ordinal.set(row.key, i)
    next = row
  }
  const session = events.filter((e) => sessionKeys.get(e.key) === sessionKey)
  return {
    byTrack,
    recent,
    timeline,
    resume,
    days,
    plays,
    distinct: distinct.size,
    stats,
    again,
    year,
    session,
    sessionKeys,
    ordinal,
    years: [...years].sort((a, b) => b - a)
  }
}
export type HistoryIndex = ReturnType<typeof historyIndex>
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
  const filtered = source.filter((e) => {
    if (matches && !matches.has(e.key)) return false
    if (f.track && e.id !== f.track) return false
    const credit = f.reportOnly ? (e.reportArtist ?? e.artist) : e.artist
    if (f.artist && credit.trim().toLowerCase() !== f.artist.trim().toLowerCase()) return false
    if (!match && f.range.kind !== 'all' && (dayOf(e) < start || dayOf(e) > end)) return false
    if (
      (f.source && f.source !== (e.source || 'local')) ||
      (f.quality && e.quality !== f.quality) ||
      (f.origin && f.origin !== e.origin)
    )
      return false
    const status = e.started ? statusOf(e, skip) : 'early'
    if (f.status ? status !== f.status : !showSkips && status === 'skipped' && !f.reportOnly) return false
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
      (!e.started || Math.floor(new Date(e.started).getHours() / 6) !== Number(f.period))
    )
      return false
    if (
      f.duration &&
      (!e.duration || f.duration !== (e.duration < 300 ? 'short' : e.duration < 1200 ? 'mid' : 'long'))
    )
      return false
    const n = data.stats.get(e.id)?.count || 0
    return !f.frequency || (f.frequency === 'once' ? n === 1 : n >= Number(f.frequency))
  })
  const results: HistoryRow[] = match ? filtered.map(match).filter((e): e is HistoryRow => !!e) : filtered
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
  ordinal?: Map<string, number>
) {
  const lines: Line[] = []
  if (!timeline) return rows.map((e) => ({ key: e.key, rows: [e] }) as Line)
  let heading: Line | undefined, group: Line | undefined
  for (const row of rows) {
    const day = row.reportDay ?? dayOf(row)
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
