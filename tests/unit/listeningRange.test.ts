import { expect, it } from 'vitest'
import {
  adjacent,
  bounds,
  calendarDays,
  dayDate,
  isoDay,
  lastDay,
  parseDay,
  shiftMonth,
  groupDays,
  localDay,
  validQuery,
  yearQuery,
  type Query
} from '../../src/core/listeningRange'
import { ListeningLog } from '../../src/core/listening'

it('accepts valid calendar input only, including both ends of the report range', () => {
  expect(parseDay('1970-01-01')).toBe(0)
  expect(parseDay('2243-12-31')).toBe(lastDay)
  expect(parseDay('2024-02-29')).toBe(localDay(new Date(2024, 1, 29)))
  for (const value of [
    '2023-02-29',
    '2024-02-30',
    '2024-06-31',
    '2024-11',
    '2024-3-1',
    '1969-12-31',
    '2244-01-01',
    '2024-04-15Z',
    ''
  ]) {
    expect(parseDay(value)).toBeUndefined()
  }
})

it('keeps a Monday-first calendar and clamps month jumps at leap days and shorter months', () => {
  const leap = parseDay('2024-02-29')!
  expect(isoDay(shiftMonth(leap, 12))).toBe('2025-02-28')
  expect(isoDay(shiftMonth(parseDay('2024-01-31')!, 1))).toBe('2024-02-29')
  expect(isoDay(shiftMonth(parseDay('2026-01-31')!, -1))).toBe('2025-12-31')
  for (const day of [0, leap, parseDay('2025-03-30')!, parseDay('2025-11-02')!, lastDay]) {
    const cells = calendarDays(day)
    const month = bounds({ kind: 'month', day })
    expect(cells.length).toBe(42)
    expect(dayDate(cells[0]).getUTCDay()).toBe(1)
    expect(cells).toContain(month.start)
    expect(cells).toContain(month.end)
    expect(cells.at(-1)).toBe(cells[0] + 41)
  }
})

it('keeps adjacent years, inclusive ranges and daily leaders consistent', () => {
  const log = new ListeningLog()
  const day = localDay(new Date(2025, 11, 31))
  const slots = Object.fromEntries([-8, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((d) => [(day + d) * 4 + 1, 1000]))
  log.load([
    { id: 'a', artist: 'A', title: 'first', slots },
    { id: 'b', artist: 'B', title: 'night', slots: { [day * 4 + 3]: 500 } }
  ])
  const daily = log.report({ kind: 'day', day })
  expect(daily.buckets.map((b) => b.ms)).toEqual([0, 1000, 0, 500])
  expect(daily.buckets[3].lead?.id).toBe('b')
  expect(daily.previous?.ms).toBe(1000)
  const week = log.report({ kind: 'week', day })
  expect(week.range).toEqual({ start: day - 2, end: day + 4 })
  expect(week.previous?.ms).toBe(2000)
  expect(week).toMatchObject({ ms: 7500, days: 7, streak: 7, step: 'day' })
  expect(log.report({ kind: 'custom', day: day - 1, end: day + 1 })).toMatchObject({
    days: 3,
    ms: 3500,
    previous: { ms: 2000 }
  })
  expect(log.report({ kind: 'all' })).toMatchObject({
    days: 10,
    ms: 10500,
    streak: 9,
    range: { start: day - 8, end: day + 5 }
  })
  expect(log.report(2025).streak).toBe(4)
})
it('uses calendar quarters, leap months and complete previous periods', () => {
  const day = localDay(new Date(2024, 1, 29))
  const month: Query = { kind: 'month', day }
  expect(bounds(month)).toEqual({ start: day - 28, end: day })
  expect(bounds(adjacent(month, 1)!)).toEqual({ start: day + 1, end: day + 31 })
  const quarter: Query = { kind: 'quarter', day }
  expect(bounds(quarter)).toEqual({ start: day - 59, end: day + 31 })
  expect(bounds(adjacent(quarter, -1)!)).toEqual({ start: day - 151, end: day - 60 })
  expect(bounds(yearQuery(2024))).toEqual({ start: day - 59, end: day + 306 })
  expect(new ListeningLog().report(quarter).step).toBe('week')
})
it('places each day in exactly one bounded chart bucket, including clipped first and last weeks', () => {
  const start = localDay(new Date(1995, 9, 13))
  for (const n of [2, 7, 28, 31, 32, 90, 120, 121, 365, 366, 730, 731, 732, 1800, 21000]) {
    const { groups, index } = groupDays({ start, end: start + n - 1 })
    expect(groups.length).toBeLessThanOrEqual(31)
    expect(groups[0].start).toBe(start)
    expect(groups.at(-1)?.end).toBe(start + n - 1)
    for (const [i, g] of groups.entries()) {
      if (i) expect(g.start).toBe(groups[i - 1].end + 1)
      expect(index(g.start, 0)).toBe(i)
      expect(index(g.end, 3)).toBe(i)
    }
  }
})
it('separates first recordings, returning tracks and listening across multiple dates or periods', () => {
  const log = new ListeningLog()
  const day = localDay(new Date(2024, 1, 29))
  const k = day * 4
  log.load([
    { id: 'a', artist: 'A', title: 'A', slots: { [k - 4]: 2000, [k]: 400, [k + 3]: 300, [k + 4]: 600 } },
    { id: 'b', artist: 'B', title: 'B', slots: { [k + 1]: 500, [k + 3]: 200 } },
    { id: 'c', artist: 'C', title: 'C', slots: { [k + 3]: 100 } }
  ])
  const daily = log.report({ kind: 'day', day })
  expect(daily.breakdown).toEqual({
    by: 'hour',
    firstTracks: 2,
    returningTracks: 1,
    repeatedTracks: 2,
    repeatedMs: 1400,
    segments: [
      { label: 0, ms: 400, count: 1, fresh: 0, days: 1 },
      { label: 1, ms: 500, count: 1, fresh: 1, days: 1 },
      { label: 2, ms: 0, count: 0, fresh: 0, days: 0 },
      { label: 3, ms: 600, count: 3, fresh: 1, days: 1 }
    ]
  })
  expect(log.report({ kind: 'custom', day, end: day }).breakdown).toEqual(daily.breakdown)
  expect(log.report({ kind: 'custom', day, end: day + 2 }).breakdown).toEqual({
    by: 'half',
    firstTracks: 2,
    returningTracks: 1,
    repeatedTracks: 1,
    repeatedMs: 1300,
    segments: [
      { label: 0, ms: 2100, count: 3, fresh: 2, days: 2 },
      { label: 1, ms: 0, count: 0, fresh: 0, days: 0 }
    ]
  })
})

it('groups each day once at week, month, quarter and year boundaries', () => {
  const day = localDay(new Date(2023, 11, 31)) // Sunday
  const log = new ListeningLog()
  const offsets = [-30, -21, -20, -11, -10, -5, -1, 0, 1]
  log.load([
    {
      id: 'a',
      artist: 'A',
      title: 'A',
      slots: Object.fromEntries(offsets.map((d) => [(day + d) * 4, 100]))
    }
  ])
  const cases: [Query, string, number[]][] = [
    [{ kind: 'week', day }, 'weekend', [1, 2]],
    [{ kind: 'month', day }, 'third', [2, 2, 4]],
    [{ kind: 'quarter', day }, 'month', [0, 0, 8]],
    [{ kind: 'year', day }, 'quarter', [0, 0, 0, 8]],
    [{ kind: 'all' }, 'year', [8, 1]]
  ]
  for (const [query, by, days] of cases) {
    const r = log.report(query)
    const segments = r.breakdown.segments
    expect(r.breakdown.by).toBe(by)
    expect(segments.map((s) => s.days)).toEqual(days)
    expect(segments.reduce((sum, s) => sum + s.ms, 0)).toBe(r.ms)
    expect(segments.reduce((sum, s) => sum + s.fresh, 0)).toBe(r.breakdown.firstTracks)
    expect(segments.map((s) => s.count)).toEqual(days.map((d) => Number(d > 0)))
  }
  expect(log.report({ kind: 'all' }).breakdown.segments.map((s) => s.label)).toEqual([2023, 2024])
})

it('rejects invalid or oversized date selectors before allocating daily data', () => {
  for (const q of [
    NaN,
    1969,
    2244,
    null,
    '2025',
    {},
    [],
    { kind: 'month', day: -1 },
    { kind: 'all', extra: true },
    { kind: 'day', day: 0.2 },
    { kind: 'custom', day: 5, end: 4 },
    { kind: 'custom', day: 0, end: 1e9 },
    { kind: 'other', day: 1 }
  ]) {
    expect(validQuery(q)).toBe(false)
    expect(() => new ListeningLog().report(q as Query)).toThrow()
  }
})
