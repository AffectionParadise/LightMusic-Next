import type { Track } from '../shared/model'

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

function breakdown(q: Query, range: Span) {
  const { start, end } = range
  const by = segmentKind(q, range)
  const groups = new Map<number, ListeningSegment>()
  const labelForDay = (kind: Exclude<Breakdown['by'], 'hour'>, day: number) => {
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
      : Array.from({ length: end - start + 1 }, (_, i) => ensure(labelForDay(by, start + i)))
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

export class ListeningLog {
  private songs = new Map<string, Recordings>()
  private current?: { song: Song; session: number }
  private cursor?: { at: number; position: number; credit: number }
  private pending = 0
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

  toJSON() {
    return [...this.songs.values()]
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

  start(session: number, track: Track, enabled: boolean) {
    this.resetClock()
    const { id, title, artist } = track
    this.current = enabled && !track.video ? { song: { id, title, artist }, session } : undefined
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
    const { song } = current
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
    let tail = 0
    if (first !== last) {
      const boundary = new Date(at)
      boundary.setHours(Math.floor(boundary.getHours() / 6) * 6, 0, 0, 0)
      tail = Math.min(ms, Math.max(0, at - boundary.getTime()))
      if (tail) entry.slots[last] = (entry.slots[last] || 0) + tail
    }
    if (ms > tail) entry.slots[first] = (entry.slots[first] || 0) + ms - tail
    this.pending += ms
    if (this.pending < 60000) return false
    this.pending = 0
    return true
  }

  report(input: number | Query, today = new Date()): ListeningReport {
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
    const daily: number[] = Array(end - start + 1).fill(0)
    const weekdays: number[] = Array(7).fill(0)
    const { step, groups, index } = groupDays(range)
    const buckets: Bucket[] = groups.map((g) => ({ ...g, ms: 0 }))
    const periods = [0, 0, 0, 0]
    const parts = breakdown(query, range)
    const tracks: Ranked[] = []
    const artists = new Map<string, { name: string; ms: number; count: number }>()
    let ms = 0
    for (const { id, title, artist, slots } of this.songs.values()) {
      let total = 0
      let earliest = Infinity,
        previously = false
      let firstDay: number | undefined
      let multipleDays = false
      const visited = new Set<ListeningSegment>()
      const perBucket = new Map<number, number>()
      for (const [key, duration] of Object.entries(slots)) {
        const k = Number(key),
          day = Math.floor(k / 4)
        const date = dayDate(day)
        years.add(date.getUTCFullYear())
        earliest = Math.min(earliest, k)
        if (previous && day >= previous.start && day <= previous.end) {
          previous.ms += duration
          previously = true
        }
        if (day < start || day > end) continue
        const group = index(day, k % 4)
        const segment = parts.at(day, k % 4)
        if (parts.data.by === 'hour' ? !periods[k % 4] : !daily[day - start]) segment.days++
        segment.ms += duration
        visited.add(segment)
        firstDay ??= day
        if (day !== firstDay) multipleDays = true
        daily[day - start] += duration
        weekdays[date.getUTCDay()] += duration
        periods[k % 4] += duration
        total += duration
        buckets[group].ms += duration
        perBucket.set(group, (perBucket.get(group) || 0) + duration)
      }
      if (!total) continue
      for (const segment of visited) segment.count++
      if (Math.floor(earliest / 4) >= start) {
        parts.data.firstTracks++
        parts.at(Math.floor(earliest / 4), earliest % 4).fresh++
      }
      if (previously) parts.data.returningTracks++
      if (multipleDays || (parts.data.by === 'hour' && visited.size >= 2)) {
        parts.data.repeatedTracks++
        parts.data.repeatedMs += total
      }
      for (const [group, time] of perBucket) {
        if (time > (buckets[group].lead?.ms || 0)) buckets[group].lead = { id, title, artist, ms: time }
      }
      ms += total
      tracks.push({ id, title, artist, ms: total })
      const name = artist.trim()
      if (name && !/^(未知艺术家|未知歌手|unknown artist)$/i.test(name)) {
        const key = name.toLowerCase()
        const group = artists.get(key) ?? { name, ms: 0, count: 0 }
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
    return {
      year,
      years: [...years].sort((a, b) => b - a),
      ms,
      days,
      streak,
      streakStart,
      daily,
      weekdays,
      artistCount: artists.size,
      count: tracks.length,
      query,
      range,
      step,
      buckets,
      previous,
      hasData: this.hasData,
      periods,
      breakdown: parts.data,
      tracks: tracks.sort(longest).slice(0, 10),
      artists: [...artists.values()].sort(longest).slice(0, 10)
    }
  }
}
