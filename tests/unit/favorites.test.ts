import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { empty, type Track, type Entity } from '../../src/shared/model'
import {
  buildFavorites,
  favoriteIds,
  favoriteKeys,
  favoritePlayable,
  orderFavorites,
  readMeta,
  readViews,
  searchFavorites,
  songIds,
  suspectDuplicates,
  resourceKey,
  restorePositions
} from '../../src/core/favorites'
import { Favorites } from '../../src/main/library/favorites'
import { Library } from '../../src/main/library/library'
import { connectDecisions, answerDecision, disconnectDecisions } from '../../src/main/decision'
import { commandSchema } from '../../src/main/commands'
import { ListeningLog } from '../../src/core/listening'
import { backup, decode } from '../../src/core/legacy'
vi.mock('electron', () => ({ dialog: {}, shell: {} }))
const track = (id: string, title: string, video = false): Track => ({
  id,
  title,
  artist: '南风',
  album: '四季',
  duration: 12,
  format: 'mp3',
  video
})
const entity: Entity = { kind: 'playlist', name: '落日歌单', by: '南风', id: '215', source: 'NC' }
function sample() {
  const s = empty()
  s.prefs = { ...s.prefs, language: 'zh' }
  s.tracks = { a: track('a', '远山'), b: track('b', '落日'), v: track('v', '落日现场', true) }
  const list = () => s.lists.find((l) => l.id === 'liked')!
  list().ids = ['v', 'a', 'b']
  s.favorites = [entity, { ...entity, source: 'QQ' }]
  const save = vi.fn()
  const listening = new ListeningLog()
  const service = new Favorites({ s, save, listening }, vi.fn())
  return { s, list, save, service, listening }
}
afterEach(() => {
  disconnectDecisions()
  vi.useRealTimers()
})
describe('favorites', () => {
  it('F01 previews only songs, preserves MV, entities and queue, then restores positions', async () => {
    const { s, list, service } = sample()
    const old = structuredClone(s)
    connectDecisions(({ token, decision }) => {
      expect(decision?.title).toContain('2 首')
      expect(decision?.description).toContain('1 个 MV')
      answerDecision(token, 'confirm')
    })
    await service.remove(
      songIds(list().ids, s.tracks).map((id) => 't:' + id),
      true
    )
    expect(list().ids).toEqual(['v'])
    expect(s.favorites).toEqual(old.favorites)
    expect(s.queue).toEqual(old.queue)
    service.act({ type: 'favoriteUndo', id: s.favoriteNotice!.undo! })
    expect(list().ids).toEqual(old.lists[1].ids)
    service.reset()
  })
  it('F02 does not remove a video when the song category is empty', async () => {
    const { s, list, service, save } = sample()
    list().ids = ['v']
    expect(songIds(list().ids, s.tracks)).toEqual([])
    await service.remove([], true)
    expect(save).not.toHaveBeenCalled()
    expect(list().ids).toEqual(['v'])
  })
  it('F03 honors explicit intent and does not rewrite existing save dates', async () => {
    const { s, list, service, save } = sample()
    list().ids = []
    service.setTracks(['b', 'b'], true)
    const old = s.favoriteMeta!['t:b'].at
    service.setTracks(['b'], true)
    service.setTracks(['a', 'b'], true)
    expect(save).toHaveBeenCalledTimes(2)
    expect(list().ids).toEqual(['a', 'b'])
    expect(s.favoriteMeta!['t:b'].at).toBe(old)
    expect(s.favoriteMeta!['t:a'].at).toBeGreaterThan(0)
    service.reset()
  })
  it('F04 distinguishes equal IDs from different providers and restores a stack in reverse', async () => {
    const { s, list, service } = sample()
    s.favoriteMeta = { 't:a': { at: 150, pinned: true }, [resourceKey(entity)]: { at: 100 } }
    await service.setEntity(entity, false)
    expect(s.favorites.map((e) => e.source)).toEqual(['QQ'])
    await service.setTracks(['a'], false)
    const undo = () => service.act({ type: 'favoriteUndo', id: s.favoriteNotice!.undo! })
    undo()
    expect(list().ids).toEqual(['v', 'a', 'b'])
    expect(s.favoriteMeta!['t:a']).toEqual({ at: 150, pinned: true })
    undo()
    expect(s.favorites.map((e) => e.source)).toEqual(['NC', 'QQ'])
    expect(s.favoriteMeta![resourceKey(entity)].at).toBe(100)
    service.reset()
  })
  it('does not duplicate a re-saved track or restore its stale date', async () => {
    const { s, list, service } = sample()
    s.favoriteMeta = { 't:a': { at: 10 } }
    await service.setTracks(['a'], false)
    const stale = s.favoriteNotice!.undo!
    service.setTracks(['a'], true)
    const newer = s.favoriteMeta!['t:a'].at
    expect(s.favoriteNotice?.undo).toBeUndefined()
    service.act({ type: 'favoriteUndo', id: stale })
    expect(list().ids).toEqual(['a', 'v', 'b'])
    expect(newer).toBeGreaterThan(10)
    expect(s.favoriteMeta!['t:a'].at).toEqual(newer)
    expect(
      restorePositions(
        ['b', 'e'],
        [
          { item: 'a', index: 0 },
          { item: 'd', index: 2 }
        ],
        String
      )
    ).toEqual(['a', 'b', 'd', 'e'])
    service.reset()
  })
  it('prepends only new songs and videos as one ordered batch, even within the same millisecond', () => {
    vi.useFakeTimers()
    const { s, list, save, service } = sample()
    s.favoriteMeta = { 't:b': { at: 123, pinned: true } }
    for (const id of ['x', 'y', 'v2', 'v3', 'z']) s.tracks[id] = track(id, id, id.startsWith('v'))
    const original = list().ids
    service.setTracks(['gone', 'b', 'y', 'v3', 'y', 'a', 'x', 'v2', 'v3'])
    expect(s.favoriteNotice?.key).toBe('t:y')
    expect(s.favoriteMeta!['t:y'].at).toBe(s.favoriteMeta!['t:v2'].at)
    service.setTracks(['z'])
    expect(list().ids).toEqual(['z', 'y', 'v3', 'x', 'v2', 'v', 'a', 'b'])
    expect(original).toEqual(['v', 'a', 'b'])
    expect(s.favoriteMeta!['t:b']).toEqual({ at: 123, pinned: true })
    expect(save).toHaveBeenCalledTimes(2)
    const rows = buildFavorites(s)
    for (const sort of ['manual', 'recent'] as const) {
      const ids = (kind: 'song' | 'mv') =>
        orderFavorites(rows.filter((r) => r.kind === kind), sort).map((r) => r.track!.id)
      expect(ids('song')).toEqual(['b', 'z', 'y', 'x', 'a'])
      expect(ids('mv')).toEqual(['v3', 'v2', 'v'])
    }
    service.reset()
  })
  it('keeps new favorites in front when undoing removals and partially re-saving a batch', async () => {
    const { s, list, service } = sample()
    for (const id of ['x', 'y', 'z']) s.tracks[id] = track(id, id)
    list().ids = ['a', 'b', 'v', 'x']
    s.favoriteMeta = { 't:a': { at: 5 }, 't:v': { at: 7 } }
    connectDecisions(({ token }) => answerDecision(token, 'confirm'))
    await service.remove(['t:a', 't:v', resourceKey(entity)])
    await service.remove(['t:b'])
    service.setTracks(['y', 'a', 'z'], true)
    service.setEntity({ ...entity, id: 'new' }, true)
    const undo = () => service.act({ type: 'favoriteUndo', id: s.favoriteNotice!.undo! })
    undo()
    expect(list().ids).toEqual(['y', 'a', 'z', 'b', 'x'])
    undo()
    expect(list().ids).toEqual(['y', 'a', 'z', 'b', 'v', 'x'])
    expect(s.favorites.map((e) => e.id)).toEqual(['new', '215', '215'])
    expect(s.favoriteMeta!['t:a'].at).toBeGreaterThan(5)
    expect(s.favoriteMeta!['t:v'].at).toBe(7)
    service.reset()
  })
  it('retains the original neighbors after re-saving an item from a more recent undo step', async () => {
    const { s, list, service } = sample()
    await service.remove(['t:a'])
    await service.remove(['t:v'])
    service.setTracks(['v'], true)
    service.act({ type: 'favoriteUndo', id: s.favoriteNotice!.undo! })
    expect(list().ids).toEqual(['v', 'a', 'b'])
    service.reset()
  })
  it('migrates dated batches once, preserving undated rows and explicit manual order across restart', () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-favorites-order-'))
    const path = join(dir.path, 'library.json')
    const ids = ['a', 'v', 'b', 'older', 'y', 'x', 'v2']
    const source = {
      version: 1,
      data: Object.fromEntries(ids.map((id) => [id, track(id, id, id.startsWith('v'))])),
      lists: [{ id: 'liked', kind: 'collection', title: '我的收藏', ids }],
      favoriteMeta: {
        't:older': { at: 100 },
        't:v': { at: 120 },
        't:y': { at: 150 },
        't:x': { at: 150 },
        't:v2': { at: 200 }
      }
    }
    writeFileSync(path, JSON.stringify(source))
    const lib = new Library(dir.path)
    expect(favoriteIds(lib.s)).toEqual(['v2', 'y', 'x', 'v', 'older', 'a', 'b'])
    expect(lib.s.favoriteMeta).toEqual(source.favoriteMeta)
    const service = new Favorites(lib, vi.fn())
    service.act({ type: 'favoriteOrder', items: ['x', 'a', 'b', 'y', 'older'], snapshot: favoriteIds(lib.s) })
    expect(favoriteIds(new Library(dir.path).s)).toEqual(['v2', 'x', 'a', 'v', 'b', 'y', 'older'])
    expect(JSON.parse(readFileSync(path, 'utf8')).newestFavoritesFirst).toBe(true)
    service.reset()
    writeFileSync(path, JSON.stringify({ ...source, favoriteViews: { song: 'manual' } }))
    expect(favoriteIds(new Library(dir.path).s)).toEqual(['a', 'v2', 'b', 'older', 'y', 'x', 'v'])
    writeFileSync(path, JSON.stringify({ ...source, newestFavoritesFirst: true }))
    expect(favoriteIds(new Library(dir.path).s)).toEqual(ids)
  })
  it('expires undo, pauses on focus and ignores an obsolete undo token', async () => {
    vi.useFakeTimers()
    const { s, list, service } = sample()
    await service.setTracks(['a'], false)
    const id = s.favoriteNotice!.undo!
    service.act({ type: 'favoriteUndo', id, hold: true })
    vi.advanceTimersByTime(9000)
    expect(s.favoriteNotice?.undo).toEqual(id)
    service.act({ type: 'favoriteUndo', id, hold: false })
    vi.advanceTimersByTime(8001)
    service.act({ type: 'favoriteUndo', id })
    expect(s.favoriteNotice).toBeUndefined()
    expect(list().ids).toEqual(['v', 'b'])
  })
  it('F05 ranks normalized names and indexes only known metadata, source and type', () => {
    const { s } = sample()
    const rows = buildFavorites(s)
    expect(searchFavorites(rows, '落日').map((r) => r.kind)).toEqual(['song', 'mv', 'playlist', 'playlist'])
    expect(searchFavorites(rows, '  Ｑｑ　南风 ').map((r) => r.key)).toEqual(['e:QQ-playlist-215'])
    expect(searchFavorites(rows, '四季').length).toBe(3)
    expect(searchFavorites(rows, 'unknown')).toHaveLength(0)
    expect(searchFavorites(rows, '网易云').length).toBe(1)
  })
  it('F06 copies a scoped selection, reports skips and does not change favorites', () => {
    const { s, list, service } = sample()
    service.act({ type: 'favoriteCopy', items: ['a', 'a', 'v', 'gone'], name: '旅途' })
    expect(s.lists.at(-1)?.ids).toEqual(['a'])
    expect(s.favoriteNotice?.message).toContain('重复 1 首 · 跳过 2 首')
    service.act({ type: 'favoriteCopy', items: ['a', 'b'], target: s.lists.at(-1)!.id })
    expect(s.lists.at(-1)?.ids).toEqual(['a', 'b'])
    expect(list().ids).toEqual(['v', 'a', 'b'])
    service.reset()
  })
  it('F07 excludes missing, restricted and external-only tracks from batch playback', () => {
    const t = track('a', '风')
    expect(favoritePlayable({ ...t, missing: true })).toBe(false)
    expect(favoritePlayable({ ...t, source: 'NC', restricted: true })).toBe(false)
    expect(favoritePlayable({ ...t, source: 'unknown' })).toBe(false)
    expect(favoritePlayable(t)).toBe(true)
  })
  it('F09 rejects stale confirmation including category changes and failed disk commits', async () => {
    const { s, list, service, save } = sample()
    connectDecisions(({ token }) => {
      s.tracks.b.video = true
      answerDecision(token, 'confirm')
    })
    expect(await service.remove(['t:a', 't:b'], true)).toContain('已变化')
    expect(save).not.toHaveBeenCalled()
    save.mockImplementation(() => {
      throw Error('disk')
    })
    await service.setTracks(['a'], false)
    expect(list().ids).toEqual(['v', 'a', 'b'])
    expect(s.favoriteNotice?.error).toBe(true)
    expect(s.favoriteNotice?.undo).toBeUndefined()
    service.reset()
  })
  it('F12 validates timestamps, preserves old order and round trips supported metadata', () => {
    const { s } = sample()
    const keys = favoriteKeys(s)
    const meta = readMeta(
      {
        't:a': { at: 201 },
        't:v': { at: 0 },
        't:b': { at: 199 },
        [resourceKey(entity)]: { at: 188, pinned: true },
        't:missing': { at: 11 }
      },
      keys,
      200
    )
    expect(Object.keys(meta).length).toBe(2)
    s.favoriteMeta = meta
    expect(orderFavorites(buildFavorites(s), 'recent').map((r) => r.key)).toEqual([
      'e:playlist-215',
      't:b',
      't:v',
      't:a',
      'e:QQ-playlist-215'
    ])
    expect(readViews({ song: 'modified', artist: 'title', unknown: 'recent' })).toEqual({ artist: 'title' })
    const decoded = decode(Buffer.from(backup(s.lists, s.tracks, {}, s.favorites, undefined, meta)), false)
    expect(decoded.favoriteMeta).toEqual(meta)
    expect(readMeta(undefined, keys)).toEqual({})
  })
  it('does not merge same-title performances or infer dates from list order', () => {
    const { s } = sample()
    s.tracks.b.title = '远山'
    s.tracks.b.version = 'Live'
    const rows = buildFavorites(s)
    expect(suspectDuplicates(rows)).toEqual(new Set(['t:a', 't:b']))
    expect(rows.every((r) => r.at === undefined)).toBe(true)
  })
  it('requires real listening evidence before offering a track for rediscovery', () => {
    const { listening } = sample()
    listening.load([{ id: 'a', title: 'X', artist: 'Y', slots: { 5000: 100 } }])
    expect(listening.olderThan(['a', 'b'], 30)).toEqual(['a'])
    listening.clear()
    expect(listening.olderThan(['a', 'b'], 30)).toEqual([])
  })
  it('validates update intents and limits IPC payloads', () => {
    for (const c of [
      { type: 'favoritePin', key: 'no', value: true },
      { type: 'favoriteOrder', snapshot: ['x'], items: [1] },
      { type: 'favoriteUndo', id: -1 },
      { type: 'favoriteCopy', items: ['x'], name: 'a', target: 'b' },
      { type: 'favoriteRemove', keys: ['e:' + 'x'.repeat(520)] },
      { type: 'like', ids: ['a'], value: 'yes' }
    ])
      expect(commandSchema.safeParse(c).success).toBe(false)
  })
})
