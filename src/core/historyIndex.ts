import type { Track } from '../shared/model'
import { canResume, separateSessions, type HistoryEvent as Row } from '../shared/playHistory'
import { dayDate, localDay } from './listeningRange'

export const dayOf = (e: Row) => (e.started ? localDay(new Date(e.started)) : -1)

// 按从新到旧顺序逐页处理一次，包括跨页会话。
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
