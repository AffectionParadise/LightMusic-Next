import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { List, Local } from '../../src/shared/model'
import { Library } from '../../src/main/library/library'
import { scheduleFolderScan } from '../../src/main/library/localLibrary'
import { MetadataFill } from '../../src/main/library/metadataFill'
import { ask } from '../../src/main/decision'
import { MusicCare } from '../../src/main/library/musicCare'
import type { LocalLibrary } from '../../src/main/library/localLibrary'
import { musicCounts, musicGroups } from '../../src/core/musicGroups'
import type { MusicCareCommand } from '../../src/shared/localLibrary'
import { commandSchema } from '../../src/main/commands'
import { editList, jotTracks, replaceListIds, type ListEdit } from '../../src/core/lists'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn(async () => 'confirm') }))
let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lightmusic-folia-library-'))
  vi.clearAllMocks()
})
afterEach(() => {
  vi.useRealTimers()
  rmSync(dir, { recursive: true, force: true })
})

it('bounds a continuous copy at twenty seconds per root and still scans after the final quiet second', () => {
  vi.useFakeTimers()
  const a = {}, b = {}, scan = vi.fn(), other = vi.fn()
  for (let i = 0; i < 40; i++) {
    expect(scan).not.toHaveBeenCalled()
    scheduleFolderScan(a, scan)
    if (i === 39) scheduleFolderScan(b, other)
    vi.advanceTimersByTime(500)
  }
  expect(scan).toHaveBeenCalledOnce()
  expect(other).not.toHaveBeenCalled()
  scheduleFolderScan(a, scan)
  vi.advanceTimersByTime(999)
  expect(scan).toHaveBeenCalledOnce()
  expect(other).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(1)
  expect(scan).toHaveBeenCalledTimes(2)
})

const original: Local = {
  id: 'file', title: 'Song', artist: 'Band', album: 'Release', path: 'music/song.flac',
  format: 'FLAC', duration: 215
}
const candidate: Local = {
  id: 'result', title: 'Song', artist: 'Composer', album: 'Release', source: 'QQ',
  format: 'AAC', duration: 215.1, remote: { albumThumbUrl: 'https://y.gtimg.cn/music/x.jpg', token: 'private' }
}

async function run(hits = [candidate]) {
  const lib = new Library(dir)
  const t = { ...original }
  lib.add([t])
  lib.s.lists.find(l => l.id === 'local')!.ids = [t.id]
  lib.s.prefs.fillCover = true
  const fill = new MetadataFill(lib, async (_, source) => hits.filter(hit => hit.source === source), vi.fn())
  await fill.request(false)
  await vi.waitFor(() => expect(fill.progress.state).toBe('done'))
  return { lib, fill, t }
}

it('holds a credit discrepancy for explicit review, defers and confirms without touching the original tags', async () => {
  const { lib, fill, t } = await run()
  expect(fill.progress.pendingReview).toBe(1)
  expect(t.localMatch).toBeUndefined()
  vi.mocked(ask).mockResolvedValueOnce('cancel')
  await fill.review()
  expect(fill.progress.pendingReview).toBe(1)
  expect(t.localMatch).toBeUndefined()
  expect(JSON.stringify(vi.mocked(ask).mock.calls)).not.toMatch(/private|song\.flac/)
  await fill.review()
  expect(fill.progress.pendingReview).toBe(0)
  expect(t.localMatch).toMatchObject({ cover: 'https://y.gtimg.cn/music/x.jpg' })
  expect(t.artist).toBe('Band')
  lib.save()
  const next = new Library(dir)
  expect(next.data[t.id].localMatch).toEqual(t.localMatch)
  await fill.request(true)
  expect(t.localMatch).toBeUndefined()
})

it('gives an exact match from a later source priority over the review queue', async () => {
  const { fill, t } = await run([candidate, { ...candidate, source: 'NC', artist: 'Band' }])
  expect(fill.progress.updated).toBe(1)
  expect(fill.progress.pendingReview).toBe(0)
  expect(t.localMatch?.cover).toBeTruthy()
})

it('never presents alternate versions, other albums or recordings with a different duration', async () => {
  const { fill, t } = await run([
    { ...candidate, title: 'Song (Live)' }, { ...candidate, album: 'Other' }, { ...candidate, duration: 245 }
  ])
  expect(fill.progress.pendingReview).toBe(0)
  expect(t.localMatch).toBeUndefined()
})

it('drops skipped candidates and revalidates changed tracks after a decision', async () => {
  const { fill, t } = await run()
  vi.mocked(ask).mockResolvedValueOnce('alternate')
  await fill.review()
  expect(fill.progress.pendingReview).toBe(0)
  expect(t.localMatch).toBeUndefined()
  await fill.request(false)
  await vi.waitFor(() => expect(fill.progress.state).toBe('done'))
  vi.mocked(ask).mockImplementationOnce(async () => { t.title = 'Changed'; return 'confirm' })
  await fill.review()
  expect(t.localMatch).toBeUndefined()
  expect(fill.progress.pendingReview).toBe(0)
})

it('separates namesakes, merges primary aliases, keeps collaborators, renames a group and restores original tags', async () => {
  const lib = new Library(dir)
  lib.add([
    { ...original, artist: 'Ａ / Guest', id: 'one', path: 'a/one', bytes: 7 },
    { ...original, artist: 'A', id: 'two', path: 'b/two' },
    { ...original, artist: 'Alias', id: 'three', path: 'c/three' }
  ])
  const ids = ['one', 'two', 'three']
  lib.s.lists.find(l => l.id === 'local')!.ids = ids
  const rows = () => ids.map((id, i) => ({ i, t: lib.s.tracks[id] }))
  const care = new MusicCare()
  const apply = async (items: string[], name?: string, target?: string, by: 'artist' | 'album' = 'artist') => {
    const command: MusicCareCommand = { type: 'musicCare', action: 'group', by, name, target, items }
    expect(commandSchema.safeParse(command).success).toBe(true)
    await care.command(command, lib, {} as LocalLibrary, vi.fn())
  }
  expect(musicCounts(rows()).artists).toBe(3)
  await apply(['one'], 'A')
  expect(musicCounts(rows()).artists).toBe(4)
  const id = lib.s.tracks.one.libraryGroup!.artist!.id
  await apply(['three'], undefined, id)
  const grouped = musicGroups(rows(), 'artists')
  expect(grouped.find(g => g.key === 'group:' + id)?.rows.map(r => r.t.id)).toEqual(['one', 'three'])
  expect(grouped.find(g => g.name === 'Guest')?.rows).toHaveLength(1)
  await apply(['one'], 'New artist', id)
  expect(lib.s.tracks.three.libraryGroup?.artist?.name).toBe('New artist')
  await apply(ids, 'Compilation', undefined, 'album')
  expect(musicCounts(rows()).albums).toBe(1)
  expect(musicGroups(rows(), 'albums')).toHaveLength(1)
  const restored = new Library(dir)
  expect(restored.s.tracks.one.libraryGroup?.artist?.name).toBe('New artist')
  restored.add([{ ...original, artist: 'Ａ / Guest', id: 'one', path: 'a/one', bytes: 7 }])
  expect(restored.s.tracks.one.libraryGroup?.album?.name).toBe('Compilation')
  restored.add([{ ...original, artist: 'Ａ / Guest', id: 'one', path: 'a/one', bytes: 9 }])
  expect(restored.s.tracks.one.libraryGroup).toBeUndefined()
  await apply(ids)
  await apply(ids, undefined, undefined, 'album')
  expect(musicCounts(rows()).artists).toBe(3)
  expect(musicCounts(rows()).albums).toBe(3)
  expect(lib.data.one.artist).toBe('Ａ / Guest')
  expect(lib.data.three.libraryGroup).toBeUndefined()
})

it('moves and sorts within one source without changing other scratchpad slots', () => {
  const snapshot = ['q1', 'local', 'q2', 'n', 'q3']
  const tracks = Object.fromEntries(snapshot.map((id, i) =>
    [id, { ...original, id, source: id.startsWith('q') ? 'QQ' : id === 'n' ? 'NC' : undefined, title: String(5 - i) }]))
  const move: ListEdit = { type: 'listEdit', id: 'scratchpad', source: 'QQ', snapshot,
    action: 'move', positions: [0], target: 2 }
  expect(commandSchema.parse(move)).toEqual(move)
  expect(editList(snapshot, move, tracks, '', false)).toEqual(['q2', 'local', 'q3', 'n', 'q1'])
  expect(editList(snapshot, { ...move, action: 'sort' }, tracks, 'title', false))
    .toEqual(['q3', 'local', 'q2', 'n', 'q1'])
  expect(editList(snapshot, { ...move, id: 'liked' }, tracks, '', false)).toBeUndefined()
  expect(editList(snapshot, { ...move, target: 3 }, tracks, '', false)).toBeUndefined()
  expect(editList(snapshot, { ...move, action: 'clear' }, tracks, '', false)).toBeUndefined()
  expect(editList(snapshot.slice(1), move, tracks, '', false)).toBeUndefined()
  expect(editList(snapshot, { ...move, source: undefined, action: 'remove', positions: [2] }, tracks, '', false))
    .toEqual(['q1', 'local', 'n', 'q3'])
})

it('retains the first collection context across restart and removes it with the item', () => {
  const lib = new Library(dir)
  lib.add([original, candidate])
  lib.s.lists.push({ id: 'mine', title: '稍后再听', kind: 'local', ids: [] })
  expect(jotTracks(lib.s.lists, ['file', 'file'], false, '搜索', 12)).toEqual({ added: 1, duplicate: 1, rejected: 0 })
  expect(jotTracks(lib.s.lists, ['file', 'result'], false, '专辑', 37)).toEqual({ added: 1, duplicate: 1, rejected: 0 })
  lib.save()
  const lists = new Library(dir).s.lists
  const list = lists.find(l => l.id === 'scratchpad')!
  expect(lists.find(l => l.id === 'mine')?.ids).toEqual([])
  expect(list.jotted).toEqual({ file: { at: 12, origin: '搜索' }, result: { at: 37, origin: '专辑' } })
  replaceListIds(list, ['result'])
  expect(list.jotted?.file).toBeUndefined()
  jotTracks(lists, ['file'], false, '播放历史', 91)
  expect(list.jotted?.file).toEqual({ at: 91, origin: '播放历史' })
})

it('reports duplicates and overflow separately, preserving oversized legacy scratchpads and undated entries', () => {
  const list: List = { id: 'scratchpad', kind: 'local', title: 'Listen later', ids: Array.from({ length: 999 }, (_, i) => String(i)) }
  expect(jotTracks([list], ['2', 'a', 'b', 'a'], true, 'Search', 70)).toEqual({ added: 1, duplicate: 2, rejected: 1 })
  expect(list.ids).toHaveLength(1000)
  expect(list).toMatchObject({ jotted: { a: { at: 70, origin: 'Search' } } })
  expect(Object.keys(list.jotted!)).toEqual(['a'])
  list.ids.push('legacy')
  expect(jotTracks([list], ['z'], true)).toEqual({ added: 0, duplicate: 0, rejected: 1 })
  expect(list.ids.at(-1)).toBe('legacy')
})
