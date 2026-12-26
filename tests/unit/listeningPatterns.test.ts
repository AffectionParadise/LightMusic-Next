import { expect, it } from 'vitest'
import { ListeningLog } from '../../src/core/listening'
import { parseDay, type Query } from '../../src/core/listeningRange'
import { PlayHistory } from '../../src/core/playHistory'
import { historyDrillFilter, historyIndex, historyResults } from '../../src/core/historyView'
import { empty } from '../../src/shared/model'
import { readReport } from '../../src/renderer/src/features/annual/readReport'

const d = (value: string) => parseDay(value)!
const day = d('2026-03-01')
const month = { kind: 'month' as const, day }
const after = new Date(2026, 3, 1)
const song = (id: string, slots: Record<number, number>, artist = '') => ({ id, title: id, artist, slots })
const patterns = (log: ListeningLog, query: Query = month, today = after) =>
  log.report(query, today).insights!.patterns!

it('rereads the entire snapshot at most once on mismatch and never retries a stale selection', async () => {
  const totals = new ListeningLog().report(month)
  const mismatch = { ...totals, plays: { state: 'inconsistent' as const } }
  const second = { ...totals, ms: 100, plays: { state: 'totals' as const } }
  let calls = 0
  const read = async () => (++calls === 1 ? mismatch : second)
  expect(await readReport(read, true, () => true)).toBe(second)
  expect(calls).toBe(2)
  calls = 0
  expect(
    await readReport(
      async () => {
        calls++
        return mismatch
      },
      true,
      () => true
    )
  ).toBe(mismatch)
  expect(calls).toBe(2)
  calls = 0
  expect(await readReport(read, true, () => false)).toBeUndefined()
  expect(calls).toBe(1)
})

it('keeps the summary available if details fail and avoids detail reads when collapsed', async () => {
  const totals = new ListeningLog().report(month)
  const calls: boolean[] = []
  const load = async (details: boolean) => {
    calls.push(details)
    if (details) throw Error('Unavailable')
    return totals
  }
  expect(await readReport(load, true, () => true)).toBe(totals)
  expect(calls).toEqual([true, false])
  calls.length = 0
  expect(await readReport(load, false, () => true)).toBe(totals)
  expect(calls).toEqual([false])
})

it('caps both elapsed spans at the shorter month and preserves the full previous comparison', () => {
  const log = new ListeningLog()
  log.load([
    song('a', {
      [(day - 28) * 4]: 5,
      [(day - 1) * 4]: 7,
      [day * 4]: 10,
      [(day + 27) * 4]: 20,
      [(day + 28) * 4]: 30,
      [(day + 30) * 4]: 40
    })
  ])
  const today = new Date(2026, 2, 31)
  expect(patterns(log, month, today).progress).toEqual({
    current: { start: day, end: day + 27, ms: 30 },
    previous: { start: day - 28, end: day - 1, ms: 12 }
  })
  expect(log.report(month, today).previous?.ms).toBe(12)
  expect(patterns(log, month, new Date(2026, 2, 2)).progress?.previous.ms).toBe(5)
  expect(patterns(log, month, new Date(2026, 2, 1)).progress).toBeUndefined()
  expect(patterns(log).progress).toBeUndefined()
  for (const q of [{ kind: 'custom', day, end: day + 30 }, { kind: 'all' }, { kind: 'day', day }] as const)
    expect(patterns(log, q, today).progress).toBeUndefined()
  for (const kind of ['week', 'quarter', 'year'] as const) {
    const p = patterns(log, { kind, day }, new Date(2026, 2, 1)).progress!
    expect(p.current.end).toBe(day - 1)
    expect(p.previous.end - p.previous.start).toBe(p.current.end - p.current.start)
  }
})

it('excludes silent dates from medians and calculates concentration and overlap on complete sets', () => {
  const log = new ListeningLog()
  const tracks = Array.from({ length: 12 }, (_, i) =>
    song('s' + i, { [(day + i) * 4]: i + 1, ...(i < 2 ? { [(day - 2) * 4]: 80 } : {}) })
  )
  const prior = Array.from({ length: 10 }, (_, i) => song('p' + i, { [(day - 1) * 4]: 100 }))
  log.load([...tracks, ...prior])
  const p = patterns(log)
  expect(p.medianMs).toBe(6.5)
  expect(p.topFiveMs).toBe(50)
  expect(p.overlap).toEqual({ common: 2, union: 22 })
  expect(log.report(month).daily.slice(0, 3)).toEqual([1, 2, 3])
  log.load(tracks.slice(0, 5))
  expect(patterns(log).medianMs).toBe(3)
  expect(patterns(log).topFiveMs).toBeUndefined()
  expect(patterns(log).overlap).toBeUndefined()
  log.load([...tracks.slice(0, 4), ...prior])
  expect(patterns(log).medianMs).toBeUndefined()
  expect(patterns(log).overlap).toBeUndefined()
})

it('uses full credits even when the tied representative tracks are outside the top ten', () => {
  const log = new ListeningLog()
  log.load([
    ...Array.from({ length: 10 }, (_, i) => song('s' + i, { [day * 4]: 90 }, 'B')),
    song('z', { [day * 4]: 40 }, ' A & B '),
    song('a', { [day * 4]: 40 }, 'a & b'),
    song('x', { [day * 4]: 20 }, 'A & B'),
    song('u', { [day * 4]: 20 }, 'Unknown Artist')
  ])
  expect(patterns(log).artists).toHaveLength(2)
  expect(patterns(log).artists[1]).toMatchObject({
    name: 'A & B',
    count: 3,
    ms: 100,
    lead: { id: 'a', ms: 40 },
    tied: 2
  })
  expect(log.report(month).artists[1]).toEqual({ name: 'A & B', ms: 100, count: 3 })
})

it('counts months by year and month, then ranks by distinct days, duration and stable id', () => {
  const log = new ListeningLog()
  const first = d('2025-01-31'),
    last = d('2026-01-01')
  const records = { [first * 4]: 1, [first * 4 + 1]: 1, [last * 4]: 1 }
  log.load([
    song('b', records),
    song('a', records),
    song('z', { ...records, [(first + 1) * 4]: 2 }),
    song('d', { ...records, [(last - 1) * 4]: 1 }),
    song('loud', { [last * 4]: 200 })
  ])
  const leaders = patterns(log, { kind: 'all' }).months!
  expect(leaders.tied).toBe(2)
  expect(leaders.leaders.map((t) => [t.id, t.months])).toEqual([
    ['z', 3],
    ['d', 3],
    ['a', 2],
    ['b', 2],
    ['loud', 1]
  ])
  expect(patterns(log, { kind: 'custom', day: first, end: first + 29 }).months).toBeDefined()
  expect(patterns(log, { kind: 'custom', day: first, end: first + 28 }).months).toBeUndefined()
})

it('requires seven complete later calendar days in the report and ignores same-day repeats and prior tracks', () => {
  const log = new ListeningLog()
  log.load(
    [1, 2, 7, 8, 9]
      .map((n) => song(String(n), { [day * 4 + 3]: 2, [day * 4]: 1, [(day + n) * 4]: 2 }))
      .concat([
        song('old', { [day * 4 - 1]: 1, [day * 4]: 1, [(day + 2) * 4]: 1 }),
        song('late', { [(day + 24) * 4]: 1, [(day + 25) * 4]: 1 })
      ])
  )
  expect(patterns(log, month, new Date(2026, 2, 8)).followUp).toBeUndefined()
  expect(patterns(log, month, new Date(2026, 2, 9)).followUp).toEqual({ eligible: 5, repeated: 3 })
  expect(patterns(log).followUp).toEqual({ eligible: 5, repeated: 3 })
  expect(log.report(month, after, true).insights!.patterns!.followUp).toBeUndefined()
  expect(patterns(log, { kind: 'custom', day, end: day + 6 }).followUp).toBeUndefined()
})

const k = day * 4
const event = (i: number, at: number, slots: Record<number, number>, id = 'a') => ({
  ...song(id, slots),
  key: 'e' + i,
  started: +new Date(2026, 2, 1) + at,
  updated: +new Date(2026, 2, 1) + at + 1000,
  ms: 1000,
  source: '',
  end: 'ended',
  origin: '',
  list: '',
  podcast: false
})
function fixture(rows: ReturnType<typeof event>[]) {
  const log = new ListeningLog()
  const state = empty()
  const book = new PlayHistory(state, log)
  book.load(rows)
  log.adjust(rows, 1)
  return { book, log, state }
}
it('reconciles individual slots even when total coverage appears valid and drops inconsistent derived data', () => {
  const one = event(1, 0, { [k]: 20 }),
    two = event(2, 1000, { [k]: 30 })
  const { book, log } = fixture([one, two])
  expect(book.report(month).plays).toBeUndefined()
  log.load([song('a', { [k]: 49, [k + 1]: 10000 })])
  expect(book.report(month, undefined, true)).toMatchObject({ ms: 10049, plays: { state: 'inconsistent' } })
  log.load([song('a', { [k]: 49 })])
  expect(book.report(month, undefined, true).plays).toEqual({ state: 'inconsistent' })
  expect(book.report(month, { keys: ['e1', 'e1', 'e2'] }, true)).toMatchObject({
    ms: 50,
    plays: { state: 'covered', ms: 50, count: 2 }
  })
  log.load([song('a', { [k]: 50, [k + 3]: 10 })])
  const exact = book.report(month, undefined, true)
  expect(exact).toMatchObject({ ms: 60, plays: { ms: 50, count: 2 } })
  book.remove('delete', ['e2'])
  expect(book.report(month, undefined, true)).toMatchObject({ ms: 30, plays: { ms: 20, count: 1 } })
  book.undo()
  expect(book.report(month, undefined, true)).toEqual(exact)
})

it('shares session boundaries with history before filtering, including 30 minutes, one extra ms and clock reversal', () => {
  const gap = 1801000
  const rows = [
    event(1, 0, { [k]: 100 }),
    event(2, gap, { [k]: 700 }),
    event(3, gap * 2, { [k]: 200 }),
    event(4, gap * 3 + 1, { [k]: 500 }),
    event(5, gap * 2, { [k]: 900 })
  ]
  const { book, state } = fixture(rows)
  const scope = { keys: ['e1', 'e3', 'e4', 'e5'] }
  const report = book.report(month, scope, true)
  expect(report.plays).toMatchObject({
    ms: 1700,
    count: 4,
    sessions: { count: 3, longestMs: 900, medianMs: 500 }
  })
  const index = historyIndex(book.page(0, {}).events, state.history, {}, state.tracks, day)
  const filter = historyDrillFilter({ range: month, scope, sessions: true, total: report.ms })
  const matches = historyResults(index, filter, new Set(), () => true, 0, false)
  expect(new Set(matches.map((row) => index.sessionKeys.get(row.key))).size).toBe(3)
  expect(book.report(month, { keys: ['e1', 'e3', 'e4'] }, true).plays).toMatchObject({
    sessions: { count: 2, medianMs: 400 }
  })
})

it('keeps credited time separate from elapsed time, retains unknown labels and clips midnight without double counting', () => {
  const one = {
    ...event(1, 0, { [k - 1]: 200, [k]: 300 }),
    source: 'kg',
    origin: 'Search',
    list: 'list1',
    podcast: true
  }
  const two = event(2, 1000, { [k]: 100 })
  const { book, log, state } = fixture([one, two])
  log.adjust([song('extra', { [k]: 400 })], 1)
  expect(book.report(month, undefined, true)).toMatchObject({
    ms: 800,
    plays: {
      ms: 400,
      count: 2,
      podcastMs: 300,
      groups: {
        source: [
          { name: 'kg', ms: 300 },
          { name: 'local', ms: 100 }
        ],
        origin: [
          { name: 'Search', ms: 300 },
          { name: '', ms: 100 }
        ],
        list: [
          { name: 'list1', ms: 300 },
          { name: '', ms: 100 }
        ]
      }
    }
  })
  expect(book.report({ kind: 'all' }, undefined, true).plays).toMatchObject({ ms: 600, count: 2 })
  const scope = { keys: ['e1', 'e1'], slots: [k] }
  const selected = book.report(month, scope, true, new Date(2026, 2, 2))
  expect(selected).toMatchObject({ ms: 300, scopedPlays: 1, plays: { ms: 300, count: 1, podcastMs: 300 } })
  expect(selected.insights!.patterns!.progress?.previous.ms).toBe(0)
  expect(book.report(month, { ...scope, slots: [] }, true).ms).toBe(0)
  state.prefs = { ...state.prefs, historyDays: 1 }
  expect(book.report(month, undefined, true, after)).toMatchObject({ ms: 800, plays: { state: 'totals' } })
  expect(book.report(month, scope, true, after).ms).toBe(0)
})

it('limits each breakdown and keeps the remainder in its denominator', () => {
  const { book } = fixture(
    Array.from({ length: 12 }, (_, i) => ({
      ...event(i + 1, i * 2000, { [k]: i + 1 }),
      source: 's' + i,
      origin: 'o' + i,
      list: 'l' + i
    }))
  )
  const plays = book.report(month, undefined, true).plays!
  if (plays.state !== 'covered') throw Error('Expected details')
  for (const rows of Object.values(plays.groups)) {
    expect(rows).toHaveLength(6)
    expect(rows[5]).toMatchObject({ other: true, ms: 28 })
    expect(rows.reduce((a, b) => a + b.ms, 0)).toBe(plays.ms)
  }
})
