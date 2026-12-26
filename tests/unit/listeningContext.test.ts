import { expect, it } from 'vitest'
import { ListeningLog } from '../../src/core/listening'
import { PlayHistory } from '../../src/core/playHistory'
import { parseDay } from '../../src/core/listeningRange'
import { empty, type Track } from '../../src/shared/model'
import type { HistoryEvent, HistoryScope } from '../../src/shared/playHistory'
import { readReport } from '../../src/renderer/src/features/annual/readReport'

const day = parseDay('2024-02-29')!
const query = { kind: 'day' as const, day }
const k = day * 4
const today = new Date(2026, 2, 5)
function row(i: number, patch: Partial<HistoryEvent> = {}): HistoryEvent {
  const ms = patch.ms ?? 1000
  const started = +new Date(2024, 1, 29) + i * 120000
  return {
    key: 'e' + i,
    id: 't' + i,
    title: 'Track ' + i,
    artist: '',
    album: 'Echo',
    source: '',
    duration: 100,
    start: 0,
    position: 100,
    covered: 1,
    end: 'changed',
    ms,
    started,
    updated: started + ms,
    slots: { [k]: ms },
    ...patch
  }
}
function setup(rows: HistoryEvent[]) {
  const state = empty()
  state.prefs = { ...state.prefs, historySkip: 10, historyDays: 0 }
  const log = new ListeningLog()
  const book = new PlayHistory(state, log)
  book.load(rows)
  log.adjust(book.toJSON(), 1)
  const report = (scope?: HistoryScope) => book.report(query, scope, true, today, true)
  const details = (scope?: HistoryScope) => {
    const plays = report(scope).plays
    if (plays?.state !== 'covered') throw Error('Missing reconciled details')
    return plays
  }
  return { state, book, log, report, details }
}

it('counts measured media coverage independently of manual flags, duration played and position', () => {
  const { details } = setup([
    row(1, { resume: 'finished', covered: 89.999, ms: 99000 }),
    row(2, { end: 'stopped', covered: 90, position: 3, ms: 45000 }),
    row(3, { end: 'ended', covered: 102, ms: 102000 }),
    row(4, { duration: 0 }),
    row(5, { covered: undefined }),
    row(6, { covered: -8 }),
    row(7, { covered: 0 }),
    row(8, { duration: Infinity })
  ])
  expect(details().behavior).toMatchObject({ whole: 8, coverage: { eligible: 3, matched: 2 } })
})

it('rejects partial credit, clipped dates, video, live or interrupted events but counts distinct keys for restarts', () => {
  const first = row(1, { id: 'a', slots: { [k]: 800, [k - 1]: 200 } })
  const { book, details } = setup([
    first,
    first,
    row(2, { id: 'a', end: 'failed' }),
    row(3, { end: 'interrupted' }),
    row(4, { video: true }),
    row(5, { end: 'active' }),
    row(6, { slots: { [k]: 900 } }),
    row(7, { id: 'a', end: 'ended' }),
    row(8, { slots: { [k + 4]: 1000 } })
  ])
  expect(details().behavior).toMatchObject({
    whole: 1,
    coverage: { eligible: 1 },
    brief: { eligible: 1, matched: 0 },
    restarted: { eligible: 5, matched: 1 }
  })
  expect(details({ keys: ['e1', 'e1', 'e8'] }).behavior.restarted).toEqual({ eligible: 1, matched: 0 })
  const all = book.report({ kind: 'all' }, undefined, true, today)
  expect(all.plays).toMatchObject({ count: 8, behavior: { whole: 3 } })
})

it('recomputes brief plays with strict boundaries and never counts resumes, stops or natural endings as early changes', () => {
  const { state, book, details } = setup([
    row(1, { ms: 9999 }),
    row(2, { ms: 10000 }),
    row(3, { duration: 10 }),
    row(4, { start: 0.1 }),
    row(5, { start: undefined }),
    row(6, { start: -1 }),
    row(7, { end: 'stopped' }),
    row(8, { end: 'ended' }),
    row(9, { duration: 0 })
  ])
  expect(details().behavior.brief).toEqual({ eligible: 4, matched: 1, seconds: 10 })
  book.load(JSON.parse(JSON.stringify(book.snapshot())))
  state.prefs.historySkip = 11
  expect(details().behavior.brief).toEqual({ eligible: 4, matched: 2, seconds: 11 })
  state.prefs.historySkip = 0
  expect(details().behavior.brief).toBeUndefined()
})

it('clips one event only once by selection, re-evaluates restarts on delete and undo, and rejects stale detail totals', () => {
  const { book, details, log, report } = setup([
    row(1, { id: 'a', slots: { [k]: 450, [k + 1]: 550 } }),
    row(2, { id: 'a' })
  ])
  expect(details({ keys: ['e1', 'e2'], slots: [k] }).behavior.whole).toBe(1)
  expect(details().behavior.whole).toBe(2)
  book.remove('delete', ['e2'])
  expect(details().behavior.restarted.matched).toBe(0)
  book.undo()
  expect(details().behavior.restarted.matched).toBe(1)
  log.clear()
  expect(report().plays).toEqual({ state: 'inconsistent' })
  book.clear()
  expect(report().ms).toBe(0)
})

function track(i: number, patch: Partial<Track> = {}): Track {
  return {
    id: 't' + i,
    title: 'Track ' + i,
    artist: '',
    album: 'Echo',
    duration: 100,
    format: '',
    ...patch
  }
}

it('keeps album identities separate by provider and release, and labels the retained name breakdown separately', () => {
  const rows = Array.from({ length: 6 }, (_, i) => row(i))
  const { state, report, details } = setup(rows)
  for (const [i, id] of ['123', '123', 'abc', '123', '0', '../bad'].entries())
    state.tracks['t' + i] = track(i, { source: i === 3 ? 'KG' : 'NC', releaseId: id })
  expect(report().library?.album).toEqual({
    knownMs: 4000,
    groups: [
      { name: 'Echo', source: 'NC', releaseId: '123', ms: 2000 },
      { name: 'Echo', source: 'KG', releaseId: '123', ms: 1000 },
      { name: 'Echo', source: 'NC', releaseId: 'abc', ms: 1000 }
    ]
  })
  expect(details().albumNames).toEqual([{ name: 'Echo', ms: 6000 }])
})

it('uses the full credited set and current metadata with single primary genres, decade and tempo boundaries', () => {
  const rows = Array.from({ length: 13 }, (_, i) => row(i))
  const { state, book, report, log } = setup(rows)
  for (const [i, bpm] of [79.9, 80, 99.9, 100, 119, 120, 139, 140, NaN, Infinity, -1, 0, 145].entries())
    state.tracks['t' + i] = track(i, {
      year: [1989, 1990, 1999, 2000, 2027, 0, NaN, 1995.1][i],
      bpm,
      genre: [' R&B / Pop', 'r&b', 'Rock;Indie', 'Rock、Pop', 'Unknown', 'N/A'][i]
    })
  const likes = state.lists.find((l) => l.id === 'liked')!
  likes.ids = ['t12', 't0', 't0']
  expect(book.report(query).library).toBeUndefined()
  expect(book.report(query, undefined, true).library).toBeUndefined()
  const library = report().library!
  expect(library.genre).toEqual({
    knownMs: 4000,
    groups: [
      { name: 'R&B', ms: 2000 },
      { name: 'Rock', ms: 2000 }
    ]
  })
  expect(library.decade).toEqual({
    knownMs: 4000,
    groups: [
      { name: '1990', ms: 2000 },
      { name: '1980', ms: 1000 },
      { name: '2000', ms: 1000 }
    ]
  })
  expect(library.tempo.knownMs).toBe(9000)
  expect(Object.fromEntries(library.tempo.groups.map(({ name, ms }) => [name, ms]))).toEqual({
    low: 1000,
    '80': 2000,
    '100': 2000,
    '120': 2000,
    high: 2000
  })
  expect(library.liked.groups).toContainEqual({ name: 'yes', ms: 2000 })
  likes.ids = ['t12']
  state.tracks.t12.genre = 'Classical'
  const sel = report({ keys: ['e12', 'e12', 'e5'] })
  expect(sel.library?.liked.groups).toContainEqual({ name: 'yes', ms: 1000 })
  expect(sel.library?.genre).toEqual({ knownMs: 1000, groups: [{ name: 'Classical', ms: 1000 }] })
  expect(log.report(query).ms).toBe(13000)
})

it('keeps unavailable items separate from other known groups and works with totals after history expiry', () => {
  const { state, book, report } = setup(Array.from({ length: 10 }, (_, i) => row(i)))
  for (let i = 0; i < 8; i++) state.tracks['t' + i] = track(i, { genre: 'G' + i })
  state.prefs.historyDays = 1
  book.prune(+today)
  const result = report()
  expect(result.plays).toEqual({ state: 'totals' })
  expect(result.ms).toBe(10000)
  expect(result.library?.genre.knownMs).toBe(8000)
  expect(result.library?.genre.groups).toHaveLength(6)
  expect(result.library?.genre.groups[5]).toEqual({ name: '', ms: 3000, other: true })
  expect(result.library?.liked).toEqual({ knownMs: 8000, groups: [{ name: 'no', ms: 8000 }] })
  state.lists = []
  expect(report().library?.liked.knownMs).toBe(0)
  expect(book.report(query, undefined, false, today, true).plays).toBeUndefined()
})

it('falls back to a plain report if library data fails, without attaching stale detail results', async () => {
  const totals = new ListeningLog().report(query)
  const calls: boolean[][] = []
  const load = async (plays: boolean, library: boolean) => {
    calls.push([plays, library])
    if (library) throw Error('Unavailable')
    return totals
  }
  expect(await readReport(load, false, () => true, true)).toBe(totals)
  expect(calls).toEqual([
    [false, true],
    [false, false]
  ])
})
