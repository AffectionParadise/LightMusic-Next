import { expect, it } from 'vitest'
import { ListeningLog } from '../../src/core/listening'
import { PlayHistory } from '../../src/core/playHistory'
import { historyDrillFilter, historyIndex, historyResults, scopeOf } from '../../src/core/historyView'
import { parseDay } from '../../src/core/listeningRange'
import { empty } from '../../src/shared/model'

const day = parseDay('2026-06-01')!
const period = { kind: 'custom' as const, day, end: day + 13 }
const song = (id: string, slots: Record<number, number>) => ({ id, title: '同名', artist: '', slots })
const k = day * 4

it('reconciles the 100-minute example by track, gap, weekday, daypart and credited date', () => {
  const log = new ListeningLog()
  const samples = [
    song('A', { [k - 8]: 1, [k + 22]: 36 }),
    song('B', { [k - 120]: 1, [k + 1]: 6, [k + 7]: 6, [k + 29]: 6, [k + 47]: 6 }),
    song('C', { [k + 11]: 8, [k + 39]: 10 }),
    song('D', { [k - 28]: 1, [k + 43]: 12 }),
    song('E', { [k + 23]: 4, [k + 24]: 6 })
  ]
  for (const song of samples) for (const slot in song.slots) song.slots[slot] *= 60000
  log.load(samples)
  const report = log.report(period)
  const { cells, groups, dayLeaders, dayRange, timeLeaders } = report.insights!
  expect(report).toMatchObject({ ms: 6000000, days: 9, count: 5 })
  expect(timeLeaders.map(({ days }) => days)).toEqual([1, 4, 2, 1, 2])
  expect(dayRange).toEqual({ min: 1, max: 4, tied: 1 })
  expect(dayLeaders.map(({ id }) => id)).toEqual(['B', 'C', 'E', 'A', 'D'])
  expect(groups.map((g) => [g.kind, g.count, g.ms / 60000])).toEqual([
    ['first', 2, 28],
    ['recent', 2, 48],
    ['gap', 1, 24]
  ])
  expect(groups[2].examples[0]).toMatchObject({ id: 'B', firstDay: day, priorDay: day - 30 })
  expect(cells).toHaveLength(28)
  expect(cells[26]).toMatchObject({ ms: 2160000, days: 1, lead: { id: 'A' } })
  expect(cells[27].ms).toBe(240000)
  expect(cells[15]).toMatchObject({ ms: 1080000, days: 2, lead: { id: 'C', days: 2, ms: 1080000 } })
  for (const [w, ms] of report.weekdays.entries())
    expect(cells.slice(w * 4, w * 4 + 4).reduce((n, c) => n + c.ms, 0)).toBe(ms)
  for (const [p, ms] of report.periods.entries())
    expect(cells.reduce((n, c, i) => n + (i % 4 === p ? c.ms : 0), 0)).toBe(ms)
  expect(log.toJSON()).toEqual(samples)
})

it('ranks all tracks before truncation and counts dates once even when credits overlap', () => {
  const log = new ListeningLog()
  log.load([
    ...Array.from({ length: 12 }, (_, n) => song('t' + (11 - n), { [k]: 9000 })),
    song('short', { [k]: 100, [k + 1]: 100, [k + 4]: 100, [k + 8]: 100 })
  ])
  const r = log.report(period)
  expect(r.tracks.some((t) => t.id === 'short')).toBe(false)
  expect(r.tracks[0].id).toBe('t11')
  const data = r.insights!
  expect(data.dayLeaders).toHaveLength(10)
  expect(data.dayLeaders[0]).toMatchObject({ id: 'short', days: 3, ms: 400 })
  expect(data.dayLeaders[1].id).toBe('t0')
  expect(data.groups[0].examples.map((t) => t.id)).toEqual(['t0', 't1', 't10'])
  expect(data.cells[4]).toMatchObject({ days: 1, ms: 108100, lead: { id: 't0', ms: 9000 } })
  expect(data.hasEarlier).toBe(false)
  log.relink('short', 't0')
  expect(log.report(period).insights!.dayLeaders[0]).toMatchObject({ id: 't0', days: 3, ms: 9400 })
  log.clear()
  expect(log.report(period).insights!.dayRange).toEqual({ min: 0, max: 0, tied: 0 })
})

it('uses the closest prior date and first date inside the query, including leap days and ties', () => {
  const start = parseDay('2024-02-29')!
  const log = new ListeningLog()
  log.load(
    [29, 30, 31, 32, 33].map((gap) =>
      song(String(gap), {
        [(start - 90) * 4]: 1,
        [(start + 1 - gap) * 4]: 1,
        [(start + 1) * 4]: gap,
        [(start + 2) * 4]: 1,
        [(start + 28) * 4]: 100
      })
    )
  )
  const { groups, dayRange } = log.report({ kind: 'custom', day: start, end: start + 2 }).insights!
  expect(groups[1]).toMatchObject({ count: 1, ms: 30 })
  expect(groups[2].count).toBe(4)
  expect(groups[2].examples.map((t) => t.id)).toEqual(['33', '32', '31'])
  expect(dayRange).toEqual({ min: 2, max: 2, tied: 5 })
})

it('intersects weekday zero and period zero with the original selection, deletion and undo', () => {
  const log = new ListeningLog()
  const s = empty()
  const book = new PlayHistory(s, log)
  const sunday = k + 24
  const prior = song('a', { [k - 120]: 60000 })
  const crossed = song('a', { [sunday - 1]: 240000, [sunday]: 360000 })
  const other = song('b', { [sunday]: 120000 })
  log.adjust([prior, crossed, other], 1)
  book.load(
    [prior, crossed, other].map((row, i) => ({
      ...row,
      key: 'e' + (i + 1),
      ms: Object.values(row.slots).reduce((a, b) => a + b),
      started: +(i === 0 ? new Date(2026, 4, 2) : new Date(2026, 5, 6, 23, 56)),
      end: 'ended'
    }))
  )
  const scope = { keys: ['e2', 'e2', 'e999'], slots: [sunday] }
  const data = historyIndex(book.page(0, {}).events, s.history, {}, s.tracks, day)
  const filter = historyDrillFilter({ range: period, scope, weekday: '0', period: '0' })
  const rows = historyResults(data, filter, new Set(), () => true, 30, false)
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ key: 'e2', contribution: 360000, reportDay: day + 6 })
  expect(scopeOf(rows)).toEqual({ keys: ['e2'], slots: [sunday] })
  const read = () => book.report(period, scope)
  expect(log.report(period).insights!.groups[2].count).toBe(1)
  expect(read().insights!.groups[0]).toMatchObject({ count: 1, ms: 360000 })
  expect(read().insights!.cells[0]).toMatchObject({ days: 1, ms: 360000 })
  expect(read().insights!.cells[27].ms).toBe(0)
  expect(book.report(period, { ...scope, slots: [] }).ms).toBe(0)
  const before = log.report(period)
  book.remove('delete', ['e2'])
  expect(read().ms).toBe(0)
  expect(log.report(period).insights!.cells[0].ms).toBe(120000)
  book.undo()
  expect(log.report(period)).toEqual(before)
  s.prefs = { ...s.prefs, historyDays: 1 }
  book.prune(+new Date(2026, 6, 1))
  expect(read().ms).toBe(0)
  expect(log.report(period)).toEqual(before)
})
