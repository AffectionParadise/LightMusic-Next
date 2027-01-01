import { completion, statusOf, type HistoryEvent as Row } from '../shared/playHistory'
import { bounds, type Query, type Span } from './listeningRange'
import { labelForDay, type Breakdown } from './listening'
import type { HistoryScope } from '../shared/playHistory'
import { dayOf, type HistoryIndex } from './historyIndex'
export { dayOf, createHistoryIndex, historyView, historyIndex, type HistoryIndex } from './historyIndex'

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

// 报告按本地计入时间查询，允许播放开始于另一天。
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

// 复用报告计入时段。历史按开始日期，报告可能排除跨日或跨六小时时段的部分播放。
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

function creditedSlot(row: HistoryRow, slot: number) {
  return !!row.slots[slot] && (!row.includedSlots || row.includedSlots.includes(slot))
}

// 报告下钻可能只保留部分时段，按钮与实际提交的报告范围使用相同资格。
export function canReportRow(row: HistoryRow) {
  if (!row.started) return false
  for (const key in row.slots) {
    if (creditedSlot(row, +key)) return true
  }
  return false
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
      if (!creditedSlot(e, slot)) continue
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
// 录制时钟未回拨则日期从新到旧。此边界仅适用于普通时间轴，报告时段可跨午夜。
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
  dates?: number[],
  repeatMinutes = 30
) {
  const lines: Line[] = []
  if (!timeline) return rows.map((e) => ({ key: e.key, rows: [e] }) as Line)
  // 这里只决定连续同曲的可见行，不改变收听片段的统计口径。
  const repeatGap = repeatMinutes * 60000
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
    if (!heading.credited && canReportRow(row)) heading.credited = true
    if (folded.has(heading.key)) continue
    if (
      gather &&
      row.started &&
      group?.rows[0].id === row.id &&
      (!ordinal || ordinal.get(row.key) === 1 + (ordinal.get(group.rows.at(-1)!.key) ?? -2)) &&
      group.rows.at(-1)!.started - row.updated <= repeatGap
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
