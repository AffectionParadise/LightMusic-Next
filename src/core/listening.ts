import type { Track } from '../shared/model'
import type { HistoryEvent } from '../shared/playHistory'
import {
  equalProgress,
  listeningInsights,
  median,
  monthNumber,
  type ArtistSummary,
  type ListeningInsightsData
} from './listeningInsights'
import type { ListeningDetails } from './listeningDetails'
import type { libraryStatistics, ListeningLibrary } from './listeningLibrary'

import {
  adjacent,
  bounds,
  dayDate,
  dayMs,
  localDay,
  groupDays,
  validQuery,
  yearQuery,
  type Span,
  type Query,
  type Step
} from './listeningRange'

type Song = Pick<Track, 'id' | 'title' | 'artist'>
type Recordings = Song & { slots: Record<number, number> }
type Ranked = Song & { ms: number }
type Bucket = Span & { ms: number; lead?: Ranked }
export type ListeningSegment = { label: number; ms: number; count: number; fresh: number; days: number }
export type Breakdown = {
  by: 'hour' | 'weekend' | 'third' | 'month' | 'quarter' | 'year' | 'half'
  segments: ListeningSegment[]
  firstTracks: number
  returningTracks: number
  repeatedTracks: number
  repeatedMs: number
}
function segmentKind(q: Query, { start, end }: Span): Breakdown['by'] {
  if (start === end) return 'hour'
  switch (q.kind) {
    case 'day':
      return 'hour'
    case 'week':
      return 'weekend'
    case 'month':
      return 'third'
    case 'quarter':
      return 'month'
    case 'year':
      return 'quarter'
    case 'all':
      if (dayDate(start).getUTCFullYear() !== dayDate(end).getUTCFullYear()) return 'year'
      return end - start >= 31 ? 'month' : 'half'
    case 'custom':
      return 'half'
  }
}

export const labelForDay = ({ start, end }: Span, kind: Exclude<Breakdown['by'], 'hour'>, day: number) => {
  if (kind === 'half') return Number(day > Math.floor((start + end) / 2))
  const d = dayDate(day)
  switch (kind) {
    case 'weekend':
      return Number(d.getUTCDay() === 0 || d.getUTCDay() === 6)
    case 'third':
      return Math.min(2, Math.floor((d.getUTCDate() - 1) / 10))
    case 'month':
      return d.getUTCMonth()
    case 'quarter':
      return Math.floor(d.getUTCMonth() / 3)
    case 'year':
      return d.getUTCFullYear()
  }
}

function breakdown(q: Query, range: Span) {
  const { start, end } = range
  const by = segmentKind(q, range)
  const groups = new Map<number, ListeningSegment>()

  const ensure = (label: number) => {
    let part = groups.get(label)
    if (!part) {
      part = { label, ms: 0, count: 0, fresh: 0, days: 0 }
      groups.set(label, part)
    }
    return part
  }
  // Resolve the calendar once per day, regardless of how many tracks share it.
  const axis =
    by === 'hour'
      ? [0, 1, 2, 3].map(ensure)
      : Array.from({ length: end - start + 1 }, (_, i) => ensure(labelForDay(range, by, start + i)))
  const data: Breakdown = {
    by,
    segments: [...groups.values()],
    firstTracks: 0,
    returningTracks: 0,
    repeatedTracks: 0,
    repeatedMs: 0
  }
  return { data, at: (d: number, period: number) => axis[by === 'hour' ? period : d - start] }
}
export type ListeningReport = {
  insights?: ListeningInsightsData
  plays?: ListeningDetails
  library?: ListeningLibrary
  scoped?: boolean
  scopedPlays?: number
  breakdown: Breakdown
  year: number
  years: number[]
  ms: number
  days: number
  streak: number
  streakStart: number
  daily: number[]
  weekdays: number[]
  artistCount: number
  count: number
  query: Query
  range: Span
  step: Step
  buckets: Bucket[]
  previous?: Span & { ms: number }
  hasData: boolean
  periods: number[]
  tracks: Ranked[]
  artists: { name: string; ms: number; count: number }[]
}

// Encode local calendar dates as consecutive integers, even on DST transitions.
// Four six-hour buckets per day, with no individual play or seek timestamps.
function slot(at: number) {
  const d = new Date(at)
  return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / dayMs) * 4 + Math.floor(d.getHours() / 6)
}

// A repeat adds listening time, but cannot complete the rest of the track.
// The currently traversed interval grows in place. Only seeks and overlaps
// need to locate or merge another interval. No seek history is persisted.
class Coverage {
  private spans: { start: number; end: number }[] = []
  private index = 0
  seconds = 0
  add(start: number, end: number) {
    const spans = this.spans
    const current = spans[this.index]
    if (
      current &&
      start >= current.start &&
      start <= current.end &&
      end < (spans[this.index + 1]?.start ?? Infinity)
    ) {
      if (end > current.end) {
        this.seconds += end - current.end
        current.end = end
      }
      return this.seconds
    }
    let i = 0,
      hi = spans.length
    while (i < hi) {
      const mid = (i + hi) >>> 1
      if (spans[mid].end < start) i = mid + 1
      else hi = mid
    }
    let next = i
    while (next < spans.length && spans[next].start <= end) {
      const span = spans[next++]
      this.seconds -= span.end - span.start
      start = Math.min(span.start, start)
      end = Math.max(span.end, end)
    }
    this.index = i
    spans.splice(i, next - i, { start, end })
    this.seconds += end - start
    return this.seconds
  }
}

export class ListeningLog {
  private coverage?: Coverage
  private songs = new Map<string, Recordings>()
  private current?: { song: Song; session: number; report: boolean; event?: HistoryEvent }
  private cursor?: { at: number; position: number; credit: number }
  private pending = 0
  credit(id: string) {
    return this.songs.get(id)?.artist
  }
  creditAt(id: string, slot: number) {
    return this.songs.get(id)?.slots[slot] ?? 0
  }

  get hasData() {
    return this.songs.size > 0
  }

  load(saved: unknown) {
    this.clear()
    if (!Array.isArray(saved)) return
    for (const row of saved) {
      if (
        !row ||
        typeof row.id !== 'string' ||
        !row.id ||
        typeof row.title !== 'string' ||
        typeof row.artist !== 'string' ||
        !row.slots ||
        typeof row.slots !== 'object'
      )
        continue
      const slots: Record<number, number> = {}
      for (const [key, value] of Object.entries(row.slots)) {
        const k = Number(key)
        if (
          Number.isInteger(k) &&
          k >= 0 &&
          k < 400000 &&
          typeof value === 'number' &&
          Number.isSafeInteger(value) &&
          value > 0 &&
          value <= dayMs
        )
          slots[k] = value
      }
      if (Object.keys(slots).length)
        this.songs.set(row.id, { id: row.id, title: row.title, artist: row.artist, slots })
    }
  }

  // A missing record is not evidence that a track has gone unplayed.
  olderThan(ids:string[],days:number,now=Date.now()){
    const cutoff=Math.floor(slot(now)/4)-days
    return ids.filter(id=>{
      const row=this.songs.get(id)
      if(!row)return false
      const slots=Object.keys(row.slots)
      return slots.length>0 && slots.every(k=>Math.floor(Number(k)/4)<=cutoff)
    })
  }

  toJSON() {
    return [...this.songs.values()]
  }
  snapshot() {
    const rows = this.toJSON()
    const row = this.current && this.songs.get(this.current.song.id)
    if (row) rows[rows.indexOf(row)] = { ...row, slots: { ...row.slots } }
    return rows
  }

  clear(ids?: Set<string>) {
    if (ids) for (const id of ids) this.songs.delete(id)
    else this.songs.clear()
    if (!ids || (this.current && ids.has(this.current.song.id))) {
      this.current = undefined
      this.resetClock()
    }
  }

  relink(from: string, to: string) {
    const old = this.songs.get(from)
    if (!old || from === to) return
    const next = this.songs.get(to) ?? { ...old, id: to, slots: {} }
    for (const [key, ms] of Object.entries(old.slots)) next.slots[+key] = (next.slots[+key] || 0) + ms
    this.songs.set(to, next)
    this.clear(new Set([from]))
  }

  // An event carries only the exact deltas it contributed to the aggregate.
  // Earlier reports may contain hours with no corresponding detailed entries.
  adjust(rows: Recordings[], sign: 1 | -1) {
    // A single track can have years of slots. Check for an empty aggregate once per
    // affected track, not once for each play removed from that track.
    const touched = new Set<string>()
    for (const { id, title, artist, slots } of rows) {
      let row = this.songs.get(id)
      if (!row && sign < 0) continue
      for (const [key, value] of Object.entries(slots)) {
        if (!row) {
          row = { id, title, artist, slots: {} }
          this.songs.set(id, row)
        }
        const next = (row.slots[+key] || 0) + sign * value
        if (next > 0) row.slots[+key] = next
        else {
          delete row.slots[+key]
          touched.add(id)
        }
      }
    }
    for (const id of touched)
      if (!Object.keys(this.songs.get(id)!.slots).length) this.songs.delete(id)
  }

  start(session: number, track: Track, enabled: boolean, event?: HistoryEvent) {
    if (this.current?.event !== event) this.coverage = event ? new Coverage() : undefined
    this.resetClock()
    const { id, title, artist } = track
    const report = enabled && !track.video
    this.current = report || event ? { song: { id, title, artist }, session, report, event } : undefined
  }

  stop() {
    this.coverage = undefined
    this.current = undefined
    this.resetClock()
  }

  resetClock() {
    this.cursor = undefined
  }

  // Only account for a moving, acknowledged media clock. Seeking or waking
  // from sleep must not turn a position jump into hours of listening.
  tick(session: number, position: number, speed: number, at = Date.now()) {
    const current = this.current
    if (!current || session !== current.session || !Number.isFinite(position) || !(speed > 0)) return false
    const previous = this.cursor
    this.cursor = { position, at, credit: 0 }
    if (!previous) return false
    const elapsed = at - previous.at
    const advance = ((position - previous.position) * 1000) / speed
    if (elapsed <= 0 || elapsed > 2500 || advance <= 0 || advance > elapsed + 350) return false
    // Preserve fractions and short scheduling gaps between IPC deliveries.
    // Never carry time across a stall, seek, pause or change of session.
    const available = elapsed + previous.credit
    const ms = Math.min(available, Math.round(advance))
    this.cursor.credit = Math.min(100, available - ms)
    if (!ms) return false
    const { song, event } = current
    if (event) {
      event.updated = at
      event.position = position
      event.ms += ms
      if (this.coverage) event.covered = this.coverage.add(previous.position, position)
    }
    this.pending += ms
    const flush = this.pending >= 60000
    if (flush) this.pending = 0
    if (!current.report) return flush
    let entry = this.songs.get(song.id)
    if (!entry) {
      entry = { ...song, slots: {} }
      this.songs.set(song.id, entry)
    } else if (entry.title !== song.title || entry.artist !== song.artist) {
      entry.title = song.title
      entry.artist = song.artist
    }
    const start = at - ms
    const first = slot(start),
      last = slot(at - 1)
    const add = (key: number, delta: number) => {
      entry.slots[key] = (entry.slots[key] || 0) + delta
      if (event) event.slots[key] = (event.slots[key] || 0) + delta
    }
    let tail = 0
    if (first !== last) {
      const boundary = new Date(at)
      boundary.setHours(Math.floor(boundary.getHours() / 6) * 6, 0, 0, 0)
      tail = Math.min(ms, Math.max(0, at - boundary.getTime()))
      if (tail) add(last, tail)
    }
    if (ms > tail) add(first, ms - tail)
    return flush
  }

  report(input: number | Query, today = new Date(), scoped = false, catalog?: ReturnType<typeof libraryStatistics>): ListeningReport {
    if (!validQuery(input)) throw Error('Invalid report range')
    const query = typeof input === 'number' ? yearQuery(input) : input
    const years = new Set([today.getFullYear()])
    let first = Infinity,
      last = -Infinity
    if (query.kind === 'all') {
      for (const row of this.songs.values())
        for (const key of Object.keys(row.slots)) {
          const d = Math.floor(Number(key) / 4)
          first = Math.min(first, d)
          last = Math.max(last, d)
        }
    }
    const range = bounds(
      query,
      first <= last ? { start: first, end: last } : { start: localDay(today), end: localDay(today) }
    )
    const { start, end } = range
    const year = dayDate(query.kind === 'all' ? end : query.day).getUTCFullYear()
    const prev = adjacent(query, -1)
    const previous = prev ? { ...bounds(prev), ms: 0 } : undefined
    const asOf = localDay(today)
    const progress = equalProgress(query, range, previous, asOf)
    let previousCount = 0
    const daily: number[] = Array(end - start + 1).fill(0)
    const weekdays: number[] = Array(7).fill(0)
    const { step, groups } = groupDays(range)
    const buckets: Bucket[] = groups.map((g) => ({ ...g, ms: 0 }))
    // Resolve the calendar once for each date shared by many songs.
    const bucketAt = new Uint32Array(daily.length)
    groups.forEach((g, i) => bucketAt.fill(i, g.start - start, g.end - start + 1))
    const weekdayAt = new Uint8Array(daily.length)
    const monthAt = new Uint16Array(daily.length)
    const periods = [0, 0, 0, 0]
    const parts = breakdown(query, range)
    let count = 0
    const insights = listeningInsights(start, daily.length, asOf, scoped)
    let hasEarlier = false
    const artists = new Map<string, ArtistSummary>()
    const perBucket = new Float64Array(buckets.length)
    const touched: number[] = []
    const visited = new Set<ListeningSegment>()
    let ms = 0
    for (const { id, title, artist, slots } of this.songs.values()) {
      let total = 0
      let earliest = Infinity,
        previously = false
      let priorDay: number | undefined
      for (const key in slots) {
        if (!Object.hasOwn(slots, key)) continue
        const k = Number(key),
          duration = slots[k],
          day = Math.floor(k / 4)
        if (!daily[day - start]) {
          const date = dayDate(day)
          years.add(date.getUTCFullYear())
          if (day >= start && day <= end) {
            weekdayAt[day - start] = date.getUTCDay()
            monthAt[day - start] = monthNumber(date)
          }
        }
        earliest = Math.min(earliest, k)
        if (previous && day >= previous.start && day <= previous.end) {
          previous.ms += duration
          if (progress && day <= progress.previous.end) progress.previous.ms += duration
          previously = true
        }
        if (day < start) {
          hasEarlier = true
          priorDay = Math.max(priorDay ?? day, day)
          continue
        }
        if (day > end) continue
        const group = step === 'period' ? k % 4 : bucketAt[day - start]
        const segment = parts.at(day, k % 4)
        if (parts.data.by === 'hour' ? !periods[k % 4] : !daily[day - start]) segment.days++
        segment.ms += duration
        visited.add(segment)
        const weekday = weekdayAt[day - start]
        insights.add(day, weekday, k % 4, duration, monthAt[day - start])
        if (progress && day <= progress.current.end) progress.current.ms += duration
        daily[day - start] += duration
        weekdays[weekday] += duration
        periods[k % 4] += duration
        total += duration
        buckets[group].ms += duration
        if (!perBucket[group]) touched.push(group)
        perBucket[group] += duration
      }
      if (previously) previousCount++
      if (!total) continue
      catalog?.add(id, total)
      for (const segment of visited) segment.count++
      if (Math.floor(earliest / 4) >= start) {
        parts.data.firstTracks++
        parts.at(Math.floor(earliest / 4), earliest % 4).fresh++
      }
      if (previously) parts.data.returningTracks++
      const track = insights.finishTrack(id, title, artist, total, priorDay)
      if (track.days > 1 || (parts.data.by === 'hour' && visited.size >= 2)) {
        parts.data.repeatedTracks++
        parts.data.repeatedMs += total
      }
      visited.clear()
      for (const group of touched) {
        const time = perBucket[group]
        if (time > (buckets[group].lead?.ms || 0)) buckets[group].lead = { id, title, artist, ms: time }
        perBucket[group] = 0
      }
      touched.length = 0
      ms += total
      count++
      const name = artist.trim()
      if (name && !/^(未知艺术家|未知歌手|unknown artist)$/i.test(name)) {
        const key = name.toLowerCase()
        const group = artists.get(key) ?? { name, ms: 0, count: 0, lead: track, tied: 0 }
        if (track.ms > group.lead.ms) {
          group.lead = track
          group.tied = 1
        } else if (track.ms === group.lead.ms) {
          group.tied++
          if (track.id < group.lead.id) group.lead = track
        }
        group.count++
        group.ms += total
        artists.set(key, group)
      }
    }
    let streak = 0,
      streakStart = -1,
      run = 0,
      days = 0
    for (const [day, duration] of daily.entries()) {
      if (duration) days++
      run = duration ? run + 1 : 0
      if (run > streak) {
        streak = run
        streakStart = day + 1 - run
      }
    }
    const longest = (a: { ms: number }, b: { ms: number }) => b.ms - a.ms
    const leaders = insights.timeLeaders
    const credits = [...artists.values()].sort(longest).slice(0, 10)
    const common = parts.data.returningTracks
    return {
      ...(catalog && { library: catalog.result() }),
      year,
      years: [...years].sort((a, b) => b - a),
      ms,
      days,
      streak,
      streakStart,
      daily,
      weekdays,
      artistCount: artists.size,
      count,
      query,
      range,
      step,
      buckets,
      previous,
      hasData: this.hasData,
      periods,
      breakdown: parts.data,
      tracks: leaders.map(({ id, title, artist, ms }) => ({ id, title, artist, ms })),
      insights: {
        patterns: {
          medianMs: days >= 5 ? median(daily.filter(Boolean)) : undefined,
          progress,
          overlap:
            count >= 5 && previousCount >= 5 ? { common, union: count + previousCount - common } : undefined,
          followUp: insights.followUp.eligible >= 5 ? insights.followUp : undefined,
          topFiveMs: count > 5 ? leaders.slice(0, 5).reduce((sum, row) => sum + row.ms, 0) : undefined,
          months: insights.months,
          artists: credits.filter((row) => row.count >= 2)
        },
        hasEarlier,
        timeLeaders: leaders.map(({ id, days }) => ({ id, days })),
        dayLeaders: insights.dayLeaders,
        dayRange: insights.dayRange,
        groups: insights.groups,
        cells: insights.cells
      },
      artists: credits.map(({ name, ms, count }) => ({ name, ms, count }))
    }
  }
}
