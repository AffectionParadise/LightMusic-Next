import type { Song, ListeningSegment, Breakdown } from '../shared/listeningReport'
export type { Song, Ranked, Bucket, ListeningSegment, Breakdown } from '../shared/listeningReport'
import { dayDate, type Span, type Query } from './listeningRange'

export type Recordings = Song & { slots: Record<number, number> }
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

export function breakdown(q: Query, range: Span) {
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
  // 同日多首曲目仅解析一次日期。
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
