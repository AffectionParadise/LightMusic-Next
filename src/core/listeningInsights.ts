import type { Track } from '../shared/model'
import { dayDate, type Query, type Span } from './listeningRange'

export type DayTrack = Pick<Track, 'id' | 'title' | 'artist'> & { ms: number; days: number }
export type Footprint = DayTrack & { firstDay: number; priorDay?: number }
export type FootprintGroup = {
  kind: 'first' | 'recent' | 'gap'
  count: number
  ms: number
  examples: Footprint[]
}
export type WeekCell = { ms: number; days: number; lead?: DayTrack }
export type MonthTrack = DayTrack & { months: number }
type TimedSpan = Span & { ms: number }
export type ArtistSummary = {
  name: string
  ms: number
  count: number
  lead: DayTrack
  tied: number
}
export type ListeningPatterns = {
  medianMs?: number
  progress?: { current: TimedSpan; previous: TimedSpan }
  overlap?: { common: number; union: number }
  followUp?: { eligible: number; repeated: number }
  topFiveMs?: number
  months?: { leaders: MonthTrack[]; tied: number }
  artists: ArtistSummary[]
}
export type ListeningInsightsData = {
  patterns?: ListeningPatterns
  hasEarlier: boolean
  timeLeaders: { id: string; days: number }[]
  dayLeaders: DayTrack[]
  dayRange: { min: number; max: number; tied: number }
  groups: FootprintGroup[]
  cells: WeekCell[]
}

const byTime = (a: DayTrack, b: DayTrack) => b.ms - a.ms || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const byDays = (a: DayTrack, b: DayTrack) => b.days - a.days || byTime(a, b)
const byMonth = (a: MonthTrack, b: MonthTrack) => b.months - a.months || byDays(a, b)
const gap = (row: Footprint) => row.firstDay - (row.priorDay ?? row.firstDay)
const byGap = (a: Footprint, b: Footprint) => gap(b) - gap(a) || byTime(a, b)

function offer<T>(rows: T[], row: T, limit: number, compare: (a: T, b: T) => number) {
  if (rows.length === limit && compare(row, rows[limit - 1]) >= 0) return
  let i = rows.length
  while (i && compare(row, rows[i - 1]) < 0) i--
  rows.splice(i, 0, row)
  if (rows.length > limit) rows.pop()
}

// Reuse the date stamps and cell subtotals across tracks. The separate period
// mask counts each date only once per cell, regardless of how many songs played.
export function listeningInsights(start: number, length: number, today: number, scoped: boolean) {
  const end = start + length - 1
  const base = monthNumber(dayDate(start))
  const span = monthNumber(dayDate(end)) - base + 1
  const monthStamp = new Uint32Array(span)
  const months: ListeningPatterns['months'] = span >= 3 ? { leaders: [], tied: 0 } : undefined
  const followUp = { eligible: 0, repeated: 0 }
  const stamp = new Uint32Array(length)
  const seen = new Uint8Array(length)
  const times = new Float64Array(28)
  const cellDays = new Uint32Array(28)
  const touched: number[] = []
  const groups: FootprintGroup[] = (['first', 'recent', 'gap'] as const).map((kind) => ({
    kind,
    count: 0,
    ms: 0,
    examples: []
  }))
  const cells: WeekCell[] = Array.from({ length: 28 }, () => ({ ms: 0, days: 0 }))
  const dayLeaders: DayTrack[] = []
  const timeLeaders: DayTrack[] = []
  const dayRange = { min: 0, max: 0, tied: 0 }
  let firstDay = Infinity
  let nextDay = Infinity
  let distinctMonths = 0
  let serial = 1
  let days = 0

  function add(day: number, weekday: number, period: number, ms: number, month: number) {
    if (stamp[day - start] !== serial) {
      stamp[day - start] = serial
      days++
      if (day < firstDay) {
        nextDay = firstDay
        firstDay = day
      } else nextDay = Math.min(nextDay, day)
      if (months && monthStamp[month - base] !== serial) {
        monthStamp[month - base] = serial
        distinctMonths++
      }
    }
    const index = weekday * 4 + period
    const cell = cells[index]
    cell.ms += ms
    const bit = 1 << period
    if (!(seen[day - start] & bit)) {
      seen[day - start] |= bit
      cell.days++
    }
    // Each track already has exactly one aggregate per date and period.
    if (!times[index]) touched.push(index)
    cellDays[index]++
    times[index] += ms
  }

  function finishTrack(id: string, title: string, artist: string, ms: number, priorDay?: number) {
    const track = { id, title, artist, ms, days }
    dayRange.min = Math.min(dayRange.min || days, days)
    if (days > dayRange.max) {
      dayRange.max = days
      dayRange.tied = 1
    } else if (days === dayRange.max) dayRange.tied++
    offer(dayLeaders, track, 10, byDays)
    // The original time ranking preserves input order for equal durations.
    offer(timeLeaders, track, 10, (a, b) => b.ms - a.ms)
    if (months) {
      const best = months.leaders[0]?.months ?? 0
      if (distinctMonths > best) months.tied = 1
      else if (distinctMonths === best) months.tied++
      offer(months.leaders, { ...track, months: distinctMonths }, 10, byMonth)
    }
    if (!scoped && priorDay === undefined && firstDay + 7 <= end && firstDay + 7 < today) {
      followUp.eligible++
      if (nextDay <= firstDay + 7) followUp.repeated++
    }

    const group = groups[priorDay === undefined ? 0 : firstDay - priorDay < 30 ? 1 : 2]
    group.count++
    group.ms += ms
    offer(
      group.examples,
      { id, title, artist, ms, days, firstDay, priorDay },
      3,
      group.kind === 'gap' ? byGap : byTime
    )

    for (const index of touched) {
      const cell = cells[index]
      const time = times[index]
      if (!cell.lead || time > cell.lead.ms || (time === cell.lead.ms && id < cell.lead.id))
        cell.lead = { id, title, artist, ms: time, days: cellDays[index] }
      times[index] = cellDays[index] = 0
    }
    serial++
    days = 0
    distinctMonths = 0
    firstDay = nextDay = Infinity
    touched.length = 0
    return track
  }

  return { add, finishTrack, groups, cells, dayRange, dayLeaders, timeLeaders, months, followUp }
}

export const monthNumber = (date: Date) => date.getUTCFullYear() * 12 + date.getUTCMonth()

// The caller owns this temporary array. Never sort the report's daily series.
export function median(values: number[]) {
  values.sort((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
}

export function equalProgress(query: Query, range: Span, previous: Span | undefined, today: number) {
  if (!previous || query.kind === 'all' || query.kind === 'day' || query.kind === 'custom') return
  if (today <= range.start || today > range.end) return
  const n = Math.min(today - range.start, previous.end - previous.start + 1)
  const firstDays = ({ start }: Span) => ({ start, end: start + n - 1, ms: 0 })
  return { current: firstDays(range), previous: firstDays(previous) }
}
