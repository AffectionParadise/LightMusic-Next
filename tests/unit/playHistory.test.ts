import { it, expect } from 'vitest'
import { empty, type Track } from '../../src/shared/model'
import { ListeningLog } from '../../src/core/listening'
import { PlayHistory } from '../../src/core/playHistory'
import { historyExport, historyExportChunks } from '../../src/core/historyExport'
import { historyDocuments, historyLookup } from '../../src/core/historySearch'
import { historyLayout } from '../../src/core/historyLayout'
import { HistorySelection } from '../../src/core/historySelection'
import { readHistoryPages } from '../../src/core/historyPages'
import {
  historyIndex,
  historyResults,
  historyLines,
  historySummary,
  defaultHistory,
  historyDrillFilter,
  scopeOf
} from '../../src/core/historyView'
import { localDay } from '../../src/core/listeningRange'
import { canResume, statusOf, validHistoryScope } from '../../src/shared/playHistory'

const at = new Date(2026, 0, 1, 0, 0, 0).getTime()
const track: Track = {
  id: 'a',
  title: '第一首',
  artist: '歌手',
  duration: 100,
  album: '专辑',
  format: 'wav'
}
function setup() {
  const s = empty()
  s.prefs = { ...s.prefs }
  s.tracks = { a: track, b: { ...track, id: 'b' }, v: { ...track, id: 'v', video: true } }
  const log = new ListeningLog()
  const book = new PlayHistory(s, log)
  function play(id = 'a', time = at) {
    book.finish('changed')
    s.session++
    book.begin(s.tracks[id], false, time)
    book.tick(0, time)
    book.tick(1, time + 1000)
    book.tick(2, time + 2000)
    return book.current
  }
  return { s, log, book, play }
}
it('preserves undated recent IDs and independent pre-upgrade totals after hide, delete and undo', () => {
  const { s, log, book, play } = setup()
  s.history = ['b', 'a', 'b']
  log.load([
    { id: 'a', title: track.title, artist: track.artist, slots: { [localDay(new Date(at)) * 4]: 9000 } }
  ])
  book.load(undefined)
  expect(s.history).toEqual(['b', 'a'])
  expect(book.page(0, {})).toMatchObject({ events: [], legacy: ['b', 'a'] })
  book.remove('hide', ['a'])
  expect(book.legacy).toEqual(['b', 'a'])
  expect(log.report(2026).ms).toBe(9000)
  book.undo()
  const first = play('a')!
  play('b')
  book.remove('delete', [first.key])
  expect(log.report(2026).ms).toBe(11000)
  play('a')
  book.undo()
  expect(s.history).toEqual(['a', 'b'])
  expect(log.report(2026).ms).toBe(15000)
  book.remove('forget', ['a'])
  expect(log.report(2026).ms).toBe(2000)
  expect(book.legacy).toEqual(['b'])
  book.undo()
  expect(log.report(2026).ms).toBe(15000)
  book.clear()
  expect(book.page(0, {}).total).toBe(0)
  expect(log.hasData).toBe(false)
})
it('debits only the actual cross-year contributions, even after report settings change and restart', () => {
  const { s, log, book, play } = setup()
  const event = play('a', at - 500)!
  expect(log.report(2025).ms).toBe(500)
  expect(log.report(2026).ms).toBe(1500)
  s.prefs.historyReports = false
  book.policy()
  book.tick(2, at + 1600)
  book.tick(3, at + 2600)
  expect(event.ms).toBe(3000)
  expect(log.report(2026).ms).toBe(1500)
  const snapshot = JSON.parse(JSON.stringify(book))
  book.load([...snapshot, ...snapshot, null, { key: 'unsafe' }])
  expect(book.page(0, {}).events).toMatchObject([{ end: 'interrupted', ms: 3000 }])
  book.remove('delete', [event.key])
  expect(log.report(2025).ms + log.report(2026).ms).toBe(0)
  book.undo()
  expect(log.report(2026).ms).toBe(1500)
})
it('never stores private plays, stale sessions, failed starts or fabricated seek time', () => {
  const { s, log, book, play } = setup()
  const event = play()!
  book.begin(track)
  book.tick(82, at + 3000)
  expect(event.ms).toBe(2000)
  expect(statusOf(event, 10)).toBe('active')
  s.privateSession = true
  book.policy()
  expect(play('b')).toBeUndefined()
  expect(s.history).toEqual(['a'])
  s.privateSession = false
  s.prefs.historyPrivate = true
  expect(play()).toBeUndefined()
  s.prefs.historyPrivate = false
  s.prefs.historyLimit = 0
  expect(play()).toBeUndefined()
  s.prefs.historyLimit = 1
  s.prefs.historyEnabled = false
  expect(play()).toBeUndefined()
  s.prefs.historyEnabled = true
  play('v')
  expect(log.report(2026).ms).toBe(2000)
  expect(book.page(0, {}).total).toBe(2)
  expect(s.history).toEqual(['v'])
})
it('does not turn repeated practice into full coverage or mark older plays complete', () => {
  const { book, log, play } = setup()
  const first = play()!
  book.tick(0, at + 2100)
  book.tick(1, at + 3100)
  book.tick(2, at + 4100)
  expect(first.covered).toBe(2)
  expect(log.report(2026).ms).toBe(4000)
  const second = play('a', at + 6000)!
  book.resume(new Set(['a']), 'finished')
  expect(statusOf(second, 10)).toBe('complete')
  expect(statusOf(first, 10)).toBe('skipped')
})
it('applies the skip threshold and visibility to the same timeline without deleting skipped events', () => {
  const { s, book, play } = setup()
  play('a')
  play('b', at + 5000)
  const index = historyIndex(book.page(0, {}).events, s.history, {}, s.tracks, localDay(new Date(at)))
  const rows = (historySkip: number, historyShowSkips: boolean, skipped = false) =>
    historyResults(
      index,
      { ...defaultHistory(), view: 'timeline', ...(skipped && { status: 'skipped' as const }) },
      new Set(),
      () => true,
      historySkip,
      historyShowSkips
    ).map((e) => e.id)
  expect(rows(10, true)).toContain('a')
  expect(rows(10, false)).not.toContain('a')
  expect(rows(10, false, true)).toContain('a')
  expect(rows(0, false)).toContain('a')
})

it.each([5, 15, 30])('连播只按 %i 分钟的界限合并相邻行，保留收听片段和原记录', interval => {
  const { s, book, play } = setup()
  play('a')
  play('a', at + 2000 + interval * 60000)
  const data = historyIndex(book.page(0, {}).events, s.history, {}, s.tracks, localDay(new Date(at)))
  const original = structuredClone(data.timeline)
  const sessions = Array.from(data.sessionKeys)
  const lines = (minutes: number, gather = true) =>
    historyLines(data.timeline, true, new Set(), gather, undefined, data.ordinal, data.dates, minutes)
  expect(lines(interval)[1].rows).toHaveLength(2)
  expect(lines(interval - 1)[1].rows).toHaveLength(1)
  expect(lines(interval, false)[1].rows).toHaveLength(1)
  expect(data.timeline).toEqual(original)
  expect(Array.from(data.sessionKeys)).toEqual(sessions)
})

it('groups repeats, filters by actual report days, and preserves positions through paging', () => {
  const { s, book, play } = setup()
  const a = play('a', at - 1000)!
  play('b')
  play('b', at + 5000)
  book.tick(3, at + 8000)
  const today = localDay(new Date(at))
  const data = historyIndex(book.page(0, {}).events, s.history, {}, s.tracks, today)
  expect(data.resume.map((e) => e.id)).toEqual(['b'])
  expect(canResume(a)).toBe(false)
  const rows = historyResults(
    data,
    { ...defaultHistory(), view: 'timeline', reportOnly: true, range: { kind: 'day', day: today } },
    new Set(),
    () => true,
    10,
    true
  )
  expect(rows.map((e) => e.id)).toEqual(['b', 'b', 'a'])
  const grouped = historyLines(rows, true, new Set(), true)
  expect(grouped[1].rows).toHaveLength(2)
  // 三次播放均计入今日，只有总时间线按开始日期分组。
  expect(grouped[0]).toMatchObject({ day: today, ms: rows[0].ms + rows[1].ms + 1000 })
  expect(historyLines(rows, true, new Set([grouped[0].key]), true)).toEqual([grouped[0]])
  const ordinary = historyLines(data.timeline, true, new Set([grouped[0].key]), true)
  expect(ordinary).toHaveLength(3)
  expect(ordinary[1].day).toBe(today - 1)
  expect(ordinary[2].rows[0].key).toBe(a.key)
  book.resume(new Set(['b']), 'hidden')
  expect(canResume(data.resume[0])).toBe(false)
  for (let i = 0; i < 1000; i++) play('a', at + 10000 + i * 3000)
  expect(book.page(0, {}).events.length).toBe(1000)
  expect(book.page(1000, {}).events.at(-1)?.key).toBe(a.key)
})
it('expiry preserves report totals and does not assign dates to legacy rows', () => {
  const { s, log, book, play } = setup()
  s.history = ['b']
  book.load(undefined)
  play()
  book.finish('stopped')
  s.prefs.historyDays = 7
  book.prune(new Date(2026, 0, 8).getTime())
  expect(book.toJSON()).toEqual([])
  expect(book.legacy).toEqual(['b'])
  expect(log.report(2026).ms).toBe(2000)
})
it('exports only public fields, escapes spreadsheet commands and leaves legacy dates blank', () => {
  const { play } = setup()
  const row = {
    ...play()!,
    title: '=HYPERLINK("unsafe")',
    artist: 'C:\\private\\path',
    id: 'secret',
    origin: 'https://example.com/?token=secret',
    started: 0
  }
  const csv = historyExport([row], 'csv')
  expect(csv).toContain("'=HYPERLINK")
  expect(csv).not.toMatch(/secret|private|1970/)
  const result = JSON.parse(historyExport([row], 'json'))
  expect(result.records[0]).toMatchObject({ startedUTC: null, listenedMs: null, artist: '', origin: '' })
  expect(result.records[0]).not.toHaveProperty('id')
})

it('drills across midnight and six-hour boundaries without attributing the full play to each report', () => {
  const { book, play, s, log } = setup()
  const day = localDay(new Date(at))
  log.load([{ id: 'a', title: track.title, artist: track.artist, slots: { [day * 4]: 9000 } }])
  const cross = play('a', at - 1000)!
  const split = play('b', at + 6 * 3600000 - 500)!
  const data = historyIndex(book.page(0, {}).events, s.history, {}, s.tracks, day)
  const range = { kind: 'day' as const, day }
  const drill = (period: string) =>
    historyResults(data, historyDrillFilter({ range, period }), new Set(), () => true, 30, false)
  const rows = drill('0')
  expect(rows.map((r) => [r.key, r.contribution, r.reportDay])).toEqual([
    [split.key, 500, day],
    [cross.key, 1000, day]
  ])
  expect(historyLines(rows, true, new Set(), false)[0]).toMatchObject({ day, ms: 1500 })
  const scope = scopeOf(rows)!
  expect(validHistoryScope(scope)).toBe(true)
  expect(book.report({ kind: 'all' }, scope).ms).toBe(1500)
  expect(book.report(range, { keys: [cross.key, cross.key, 'e999'] }).ms).toBe(1000)
  expect(book.report(range, scopeOf(drill('1'))!).ms).toBe(1500)
  expect(log.report(range).ms).toBe(12000)
  book.remove('delete', [cross.key])
  expect(book.report(range, scope).ms).toBe(500)
  book.undo()
  expect(book.report(range, scope).ms).toBe(1500)
})

it('matches report artist changes, segment and exact selection without rewriting historical metadata', () => {
  const { book, s, play } = setup()
  const day = localDay(new Date(at))
  const first = play('a', at)!
  s.tracks.a = { ...track, artist: 'Indigo Lake' }
  play('a', at + 2 * 86400000)
  const data = historyIndex(book.page(0, {}).events, s.history, {}, s.tracks, day + 2)
  const filter = historyDrillFilter({
    range: { kind: 'week', day },
    artist: ' INDIGO lake ',
    segment: { span: { start: day - 3, end: day + 3 }, by: 'weekend', label: 0 }
  })
  const rows = historyResults(data, filter, new Set(), () => true, 0, true)
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({
    key: first.key,
    artist: '歌手',
    reportArtist: 'Indigo Lake',
    contribution: 2000
  })
  expect(
    historyResults(data, { ...filter, scope: { keys: ['e999'] } }, new Set(), () => true, 0, true)
  ).toHaveLength(0)
  expect(scopeOf([{ ...first, slots: {} }])).toBeUndefined()
})

it('groups continuous plays across dates, keeps real breaks, and never merges non-adjacent search hits', () => {
  const { book, s, play } = setup()
  const day = localDay(new Date(at))
  play('a', at - 15000)
  play('b', at)
  play('a', at + 20000)
  play('a', at + 32 * 60000)
  const data = historyIndex(book.page(0, {}).events, s.history, {}, s.tracks, day)
  const hits = historyResults(
    data,
    { ...defaultHistory(), view: 'timeline', favorite: 'liked', access: 'ready' },
    new Set(['a']),
    () => true,
    0,
    true
  )
  expect(hits).toHaveLength(3)
  const lines = historyLines(hits, true, new Set(), true, data.sessionKeys, data.ordinal)
  expect(lines.filter((line) => line.session).map((h) => h.rows.length)).toEqual([1, 2])
  expect(lines.some((line) => line.group)).toBe(false)
  expect(data.session).toHaveLength(1)
})
it('accepts only event keys and integer listening slots for scoped report IPC', () => {
  expect(validHistoryScope({ keys: ['e1', 'e235'], slots: [81816] })).toBe(true)
  for (const bad of [
    null,
    {},
    [],
    { keys: [] },
    { keys: ['l:a'] },
    { keys: ['e1'], ms: 4000 },
    { keys: ['e2'], slots: [-1] },
    { keys: ['e2'], slots: [1.5] },
    { keys: ['e1'], slots: '0' }
  ]) {
    expect(validHistoryScope(bad)).toBe(false)
  }
})

it('keeps sessions across page boundaries, validates revisions and reuses an unchanged tail', async () => {
  const { book, play } = setup()
  const today = localDay(new Date(at))
  for (let i = 0; i < 2010; i++) play(i % 2 ? 'a' : 'b', at + i * 3000)
  const calls: number[] = [],
    previews: number[] = []
  const options = {
    today,
    read: async (offset: number) => {
      calls.push(offset)
      return structuredClone(book.page(offset, {}, at))
    },
    preview: (value: { index: { events: unknown[] } }) => {
      previews.push(value.index.events.length)
    },
    cancelled: () => false
  }
  const page = (await readHistoryPages(options))!
  expect(calls).toEqual([0, 1000, 2000])
  expect(previews).toEqual([1000])
  expect(page.index.session).toHaveLength(2010)
  expect(new Set(page.index.sessionKeys.values()).size).toBe(1)
  calls.length = 0
  expect(await readHistoryPages({ ...options, previous: page })).toBe(page)
  expect(calls).toEqual([0])
  book.tick(3, at + 2010 * 3000)
  const updated = (await readHistoryPages({ ...options, previous: page }))!
  expect(updated.index.ordinal).toBe(page.index.ordinal)
  expect(updated.index.events[0].ms).toBe(3000)
  expect(page.index.events[0].ms).toBe(2000)
  expect(updated.index.stats.get('a')!.ms).toBe(page.index.stats.get('a')!.ms + 1000)
  expect(updated.index.days[6]).toBe(page.index.days[6] + 1000)
  calls.length = 0
  play('b', at + 2011 * 3000)
  const appended = (await readHistoryPages({ ...options, previous: updated }))!
  expect(calls).toEqual([0])
  expect(appended.index.events.at(-1)?.key).toBe('e1')
  expect(appended.index.events[1].end).toBe('changed')
  expect(appended.index.events).toHaveLength(2011)
  const changed = await readHistoryPages({
    ...options,
    read: async (offset) => {
      if (offset === 1000) book.remove('delete', ['e9'])
      return options.read(offset)
    }
  })
  expect(changed).toBeUndefined()
  calls.length = 0
  const afterDelete = await readHistoryPages({ ...options, previous: appended })
  expect(calls).toEqual([0, 1000, 2000])
  expect(afterDelete?.index.ordinal.has('e9')).toBe(false)
})
it('never publishes a truncated result after cancellation or a missing page', async () => {
  const { book, play } = setup()
  play()
  const row = book.page(0, {})
  const options = {
    today: 1,
    read: async (offset: number) => ({ ...row, total: 2, events: offset ? [] : row.events }),
    cancelled: () => false
  }
  await expect(readHistoryPages(options)).rejects.toThrow('Invalid history page')
  expect(await readHistoryPages({ ...options, cancelled: () => true })).toBeUndefined()
})
it('holds selection membership across additions and group toggles without mutating earlier snapshots', () => {
  const rows = Array.from({ length: 50000 }, (_, i) => 'e' + i)
  const selection = HistorySelection.of(rows)
  rows.unshift('new')
  expect(selection.has('new')).toBe(false)
  const partial = selection.with(['e4', 'e4'], false)
  expect(partial.size).toBe(49999)
  expect(selection.has('e4')).toBe(true)
  expect(partial.has('e4')).toBe(false)
  const group = partial.with(rows.slice(1, 251), false)
  expect(group.size).toBe(49750)
  expect(group.with(['e4', 'e4'], true).size).toBe(49751)
  expect(group.has('e250')).toBe(true)
})
it('combines duration, coverage, weekday and credit with dates actually counted in a report', () => {
  const { s, book, play } = setup()
  const saturday = at + 2 * 86400000
  const day = localDay(new Date(saturday))
  const cross = play('a', saturday - 1000)!
  const later = play('b', saturday + 10000)!
  later.covered = 93
  later.ms = 61000
  later.slots = {}
  const data = historyIndex(book.page(0, {}).events, s.history, {}, s.tracks, day)
  const filter = { ...defaultHistory(), view: 'timeline' as const, weekday: 'weekend' }
  const read = (f: ReturnType<typeof defaultHistory>) =>
    historyResults(data, f, new Set(), () => true, 0, true)
  expect(read({ ...filter, credit: 'no', listened: '60', coverage: 'high' }).map((row) => row.key)).toEqual(
    [later.key]
  )
  expect(read({ ...filter, credit: 'yes' })).toEqual([])
  expect(read({ ...filter, reportOnly: true })).toMatchObject([{ key: cross.key, contribution: 1000 }])
  expect(read({ ...filter, reportOnly: true, listened: '2' })).toEqual([])
  expect(read({ ...filter, weekday: '5' }).map((e) => e.key)).toEqual([cross.key])
})
it('debits and restores repeated slots in bulk without removing earlier totals', () => {
  const { log } = setup()
  const first = localDay(new Date(at)) * 4
  const plays = Array.from({ length: 5000 }, (_, i) => ({
    id: 'a',
    title: 'A',
    artist: 'One',
    slots: { [first + Math.floor(i / 5)]: 2000 }
  }))
  log.load([{ id: 'a', title: 'A', artist: 'One', slots: { [first]: 4000 } }])
  log.adjust(plays, 1)
  expect(log.report({ kind: 'all' }).ms).toBe(10004000)
  log.adjust(plays, -1)
  expect(log.report({ kind: 'all' }).ms).toBe(4000)
  log.adjust(plays, 1)
  expect(log.report({ kind: 'all' }).ms).toBe(10004000)
})
it('invalidates the cached tail only when a new credit becomes effective', () => {
  const { s, book, play } = setup()
  play()
  const before = book.page(0, {}).tailRevision
  play('a', at + 3000)
  expect(book.page(0, {}).tailRevision).toBe(before)
  s.tracks.a = { ...track, artist: '新署名' }
  play('a', at + 6000)
  expect(book.page(0, {}).tailRevision).not.toBe(before)
  expect(book.page(0, {}).events[2].reportArtist).toBe('新署名')
})
it('streams large exports in order with one header and stable snapshots of active time', () => {
  const { book, play } = setup()
  for (let i = 0; i < 1200; i++) play('a', at + i * 3000)
  const rows = book.rows(['e1200', 'e1', 'missing', 'e100'])
  expect(rows.map((e) => e.key)).toEqual(['e1200', 'e1', 'e100'])
  book.tick(3, at + 1200 * 3000)
  expect(rows[0].ms).toBe(2000)
  const all = book.rows(Array.from({ length: 1200 }, (_, i) => 'e' + (i + 1)))
  const json = [...historyExportChunks(all, 'json')]
  expect(json.length).toBeGreaterThan(1)
  const result = JSON.parse(json.join(''))
  expect(result.records).toHaveLength(1200)
  expect(result.records.at(-1).listenedMs).toBe(3000)
  const csv = [...historyExportChunks(all, 'csv')]
  expect(csv.length).toBeGreaterThan(1)
  expect(csv.join('').split('\r\n')).toHaveLength(1201)
  expect(csv.join('').match(/\uFEFF/g)).toHaveLength(1)
})

it('reuses fields across renamed plays, supports multi-field terms and keeps legacy hits unique', async () => {
  const { s, book, play } = setup()
  const early = play('a', at)!
  early.album = '现场录音 07'
  early.origin = '旧歌单'
  const latest = play('a', at + 3000)!
  latest.album = '现场录音 18'
  s.tracks.a = { ...track, title: '新标题' }
  const data = historyIndex(
    book.page(0, {}).events,
    ['a', 'b'],
    { b: 10 },
    s.tracks,
    localDay(new Date(at))
  )
  const docs = await historyDocuments(
    data,
    s.tracks,
    () => '本地\nLocal',
    () => false
  )
  expect(docs!.keys).toEqual([latest.key, early.key, 'l:b'])
  expect(docs!.dictionary.words.filter((w) => w === '第一首')).toHaveLength(1)
  const lookup = historyLookup(docs!.dictionary)
  const matches = (q: string) => docs!.keys.filter((_, i) => lookup.match(q)(i))
  expect(matches('新标题 现场录音 07 local')).toEqual([early.key])
  expect(matches('旧歌单')).toEqual([early.key])
  expect(matches('第一首歌手现场录音18')).toEqual([latest.key])
  expect(matches('不存在')).toEqual([])
})

it('finds a calendar slice with equal dates, undated tails and out-of-order clocks', () => {
  const { s, play } = setup()
  const day = localDay(new Date(at))
  const events = [
    play('a', at - 86400000)!,
    play('b', at)!,
    play('a', at + 1)!,
    play('a', at + 86400000)!
  ].reverse()
  function get(order: typeof events, period?: string) {
    const index = historyIndex(order, [], {}, s.tracks, day, ['v'])
    return historyResults(
      index,
      { ...defaultHistory(), view: 'timeline', range: { kind: 'day', day }, period },
      new Set(),
      () => true,
      0,
      true
    )
  }
  expect(get(events)).toEqual(events.slice(1, 3))
  expect(get(events, '0')).toEqual(events.slice(1, 3))
  expect(get(events, '2')).toEqual([])
  expect(get([events[2], events[0], events[3], events[1]])).toEqual([events[2], events[1]])
})

it('counts a play once per report and limits period reports to the credited intersection', () => {
  const { book, play } = setup()
  const day = localDay(new Date(at))
  const cross = play('a', at - 1000)!
  const next = play('a', at + 86400000)!
  const today = { kind: 'day' as const, day }
  const rows = [cross, next]
  expect(historySummary(rows, today)).toMatchObject({
    periods: [1000, 0, 0, 0],
    credited: 1000,
    ms: 4000,
    tracks: 1
  })
  const scope = scopeOf(rows, 0, today)!
  expect(scope).toEqual({ keys: [cross.key], slots: [day * 4] })
  expect(book.report({ kind: 'all' }, scope)).toMatchObject({ ms: 1000, scopedPlays: 1 })
  expect(book.report(today, scopeOf(rows)!)).toMatchObject({ ms: 1000, scopedPlays: 1 })
  expect(book.report({ kind: 'all' }, scopeOf(rows)!)).toMatchObject({ ms: 4000, scopedPlays: 2 })
  expect(scopeOf(rows, 3, today)).toBeUndefined()
  expect(
    historySummary([{ ...cross, contribution: 1000, includedSlots: [day * 4] }], { kind: 'all' }).periods
  ).toEqual([1000, 0, 0, 0])
})

it('bounds the mounted window and keeps the right sticky date across long jumps and folds', () => {
  const { play } = setup()
  const event = play()!
  const rows = Array.from({ length: 50000 }, (_, i) => ({
    ...event,
    key: 'e' + i,
    started: at - Math.floor(i / 100) * 86400000
  }))
  const lines = historyLines(rows, true, new Set(), false)
  const layout = historyLayout(lines)
  expect(layout.height).toBe(50000 * 64 + 500 * 43)
  const target = layout.heads[420]
  expect(layout.windowAt(layout.offsets[target] - 0.5, 680).sticky).toBe(layout.heads[419])
  expect(layout.windowAt(layout.offsets[target], 680).sticky).toBe(target)
  const end = layout.windowAt(layout.height - 540, 680)
  expect(end.end).toBe(lines.length)
  expect(end.end - end.first).toBeLessThan(24)
  expect(end.sticky).toBe(layout.heads.at(-1))
  expect(historyLayout(historyLines(rows, true, new Set([lines[0].key]), false)).height).toBe(
    layout.height - 6400
  )
})
