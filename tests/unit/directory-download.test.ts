import { afterEach, expect, it, vi } from 'vitest'
import { fileStem } from '../../src/core/naming'
import { requireSource } from '../../src/services/sources/registry'
import type { Results } from '../../src/services/catalogue/catalogue'
import { mkdtemp, mkdir, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commandSchema } from '../../src/main/commands'
import { canQueueDirectorySong } from '../../src/main/playback/directoryPlay'
import {
  collectDirectory,
  directoryCandidates,
  readDirectory,
  folderName,
  folderPath,
  checkFolder
} from '../../src/main/downloads/directoryDownload'
import type { Local } from '../../src/shared/model'
import { downloadName } from '../../src/shared/download'
import { directoryKind } from '../../src/shared/directoryDownload'

const page = (ids: string[], more?: boolean, total?: number) => ({
  songs: ids.map((id) => ({ id }) as Local),
  more,
  total
})
it('collects beyond the currently visible page, deduplicating in first-seen order', async () => {
  const pages = [page(['a', 'b'], true), page(['b', 'c'], true), page(['d'], false)]
  const result = await collectDirectory(async (n) => pages[n - 1], true)
  expect(result.songs.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd'])
  expect(result.missing).toBe(0)
  expect(result.duplicates).toBe(1)
  expect((await collectDirectory(async () => page(['a'], false, 3), true)).missing).toBe(2)
})
it('plays all positions in a playlist snapshot without changing download deduplication', async () => {
  const pages = [page(['a', 'b'], true, 4), page(['b', 'c'], false, 4)]
  const load = async (_kind: string, _id: string, n: number) => ({ items: [], ...pages[n - 1] })
  const play = await readDirectory('NC', 'playlistId', '7', load, 'play')
  expect(play.songs.map(t => t.id)).toEqual(['a', 'b', 'b', 'c'])
  const download = await readDirectory('NC', 'playlistId', '7', load)
  expect(download.songs.map(t => t.id)).toEqual(['a', 'b', 'c'])
  const stuck = async () => ({ items: [], ...page(['a'], true, 100) })
  await expect(readDirectory('NC', 'artistId', '7', stuck, 'play')).rejects.toThrow('Repeated')
})

it('preserves repeated positions in a fixed snapshot while retaining the tail', async () => {
  const ids = Array.from({ length: 30 }, (_, i) => 'a' + i)
  const load = async (_kind: string, _id: string, n: number) => ({
    items: [], ...page(n === 3 ? ['tail'] : ids, n < 3, 61)
  })
  const result = await collectDirectory((n) => load('playlistId', '7', n), true, true)
  expect(result.songs.map(t => t.id)).toEqual([...ids, ...ids, 'tail'])
  expect(result).toMatchObject({ duplicates: 30, missing: 0 })
  await expect(collectDirectory((n) => load('playlistId', '7', n), true)).rejects.toThrow('Repeated')
})

it('distinguishes original downloads, optional alternate recordings, and exclusions', () => {
  const original = { source: 'NC', id: 'a', remote: { id: 7 }, artist: 'Test', title: 'Title' } as unknown as Local
  const song = (id: string, patch: Partial<Local> = {}) => ({ ...original, id, ...patch })
  const songs = [
    song('price', { remote: { isVip: 1, payDown: 1 } }),
    song('denied', { noDownload: true }),
    song('trial', { remote: { trialInfo: {} } }),
    song('video', { video: true, remote: { canDownload: 0 } }),
    song('local', { path: 'local.wav' }), song('wrong', { source: 'QQ' }), song('lost', { missing: true }),
    song('done'), song('active'), song('sidecar'), undefined
  ]
  const jobs = [
    { id: 'copy-1', trackId: 'active', state: '已暂停' }, { id: 'done', state: '已完成' },
    { id: 'lyrics', trackId: 'sidecar', kind: 'lyrics' as const, state: '下载中' }
  ].map(job => ({ ...job, title: '', bytes: 0, total: 0 }))
  const direct = directoryCandidates(songs, jobs, false, 'NC')
  expect(direct.available.map(t => t.id)).toEqual(['price', 'done', 'sidecar'])
  expect(direct).toMatchObject({ skipped: 7, pending: 1 })
  const automatic = directoryCandidates(songs, jobs, true, 'NC')
  expect(automatic.available.map(t => t.id)).toEqual(['price', 'denied', 'trial', 'done', 'sidecar'])
  expect([...automatic.alternatives]).toEqual(['denied', 'trial'])
  const login = song('login', { restricted: true, remote: { needLogin: true, id: 7 } })
  expect(directoryCandidates([login], [], false).available).toHaveLength(0)
  expect(directoryCandidates([login], [], false, 'NC', true).available).toEqual([login])
  expect(login.restricted).toBe(true)
  expect(directoryCandidates([{...login, noDownload:true}], [], false, 'NC', true).available).toHaveLength(0)
})

it('only accepts a directory key and excludes non-recording profiles', () => {
  const req = { type: 'playDirectory', key: 'NC-playlist-7' }
  expect(commandSchema.safeParse(req).success).toBe(true)
  for (const key of ['', undefined, 'x'.repeat(1025)])
    expect(commandSchema.safeParse({ ...req, key }).success).toBe(false)
  expect(commandSchema.safeParse({ ...req, ids: ['a'] }).success).toBe(false)
  const item = { id: '7', name: 'Test', by: '', source: 'NC' }
  for (const kind of ['artist', 'rank', 'playlist', 'album', 'radio'] as const)
    expect(directoryKind({ ...item, kind })).toBe(kind + 'Id')
  expect(directoryKind({ ...item, kind: 'user' })).toBeUndefined()
})

it('rejects incomplete and repeated pages without quietly queueing a truncated selection', async () => {
  await expect(collectDirectory(async () => page(['a'], true), true)).rejects.toThrow('Repeated')
  await expect(collectDirectory(async () => page([], true), true)).rejects.toThrow('Empty')
  await expect(collectDirectory(async () => ({ ...page(['a']), failed: ['QQ'] }), true)).rejects.toThrow(
    'Incomplete'
  )
  await expect(
    collectDirectory(async () => page(Array.from({ length: 10001 }, (_, i) => String(i))), false)
  ).rejects.toThrow('limit')
  expect((await collectDirectory(async () => page(['a']), true)).songs).toHaveLength(1)
})
afterEach(() => vi.unstubAllGlobals())

it('collects 10,000 unique tracks in order and reports hidden entries only once', async () => {
  const result = await collectDirectory(
    async (n) => ({
      ...page(
        Array.from({ length: 100 }, (_, i) => String((n - 1) * 100 + i)),
        n < 100,
        10000
      ),
      ncGap: { positions: [], unlisted: 2 }
    }),
    true
  )
  expect(result.songs.map((t) => t.id)).toEqual(Array.from({ length: 10000 }, (_, i) => String(i)))
  expect(result.missing).toBe(2)
})

it('reads a single NetEase playlist snapshot per transfer, including chart entries', async () => {
  const read = vi.fn(async () =>
    Response.json({
      code: 200,
      playlist: { id: 7, trackCount: 35, trackIds: Array.from({ length: 31 }, () => ({})) }
    })
  )
  vi.stubGlobal('fetch', read)
  const open = requireSource('NC').downloadPages!
  for (const kind of ['playlistId', 'rankId'] as const) {
    const pages = open(kind, '7')!
    const result = await collectDirectory((n) => pages(n, new AbortController().signal), true)
    expect(result.missing).toBe(35)
  }
  expect(read).toHaveBeenCalledTimes(2)
})

it('continues past identified gaps and stops at the declared end', async () => {
  const result = await collectDirectory(
    async (n) =>
      n === 3
        ? page(['last'], false, 61)
        : {
            ...page([], true, 61),
            ncGap: { positions: Array.from({ length: 30 }, (_, i) => (n - 1) * 30 + i + 1), unlisted: 0 }
          },
    true
  )
  expect(result.songs.map((t) => t.id)).toEqual(['last'])
  expect(result.missing).toBe(60)
})

it('filters unavailable recordings before queueing without treating download or price hints as play restrictions', () => {
  const song = { id: 'a', source: 'NC' } as Local
  const canPlay = (patch: Partial<Local>) => canQueueDirectorySong({ ...song, ...patch }, 'NC')
  expect(canPlay({ missing: true })).toBe(false)
  expect(canPlay({ source: 'QQ' })).toBe(false)
  expect(canPlay({ restricted: true })).toBe(false)
  for (const remote of [{ trialInfo: {} }, { previewOnly: 1 }, { isDrm: true }, { playAuth: 'required' }])
    expect(canPlay({ remote })).toBe(false)
  expect(canPlay({ noDownload: true, remote: { isVip: 1, payDown: 1 } })).toBe(true)
  expect(canPlay({ video: true, remote: { previewOnly: true } })).toBe(false)
  expect(canQueueDirectorySong({ ...song, source: 'LZ', album: '专辑' }, 'LZ')).toBe(false)
})

it('continues past KuGou pages containing only unavailable positions', async () => {
  const result = await collectDirectory(async n => n === 3 ? page(['last'], false, 5) : {
    ...page([], true, 5),
    kg: { unavailablePositions: [n * 2 - 1, n * 2] }
  }, true)
  expect(result.songs.map(t => t.id)).toEqual(['last'])
  expect(result.missing).toBe(4)
  const repeated = async () => ({ ...page([], true), kg: { unavailablePositions: [1, 2] } })
  await expect(collectDirectory(repeated, true)).rejects.toThrow('Repeated')
})

it('does not replace the queue with a preview or with search matches for an album', async () => {
  const part = { items: [], ...page(['one'], false) }
  for (const [source, kind, result] of [
    ['XM', 'radioId', { ...part, xm: { partial: { page: 1, sort: 0 } } }],
    ['XM', 'radioId', { ...part, songs: [{ ...part.songs[0], remote: { catalogueMatch: true } }] }],
    ['KG', 'rankId', { ...part, kg: { partial: true } }],
    ['BI', 'playlistId', { ...part, bili: { partial: 'seasonPreview' } }]
  ] satisfies [string, 'radioId' | 'rankId' | 'playlistId', Results][]) {
    await expect(readDirectory(source, kind, '7', async () => result, 'play')).rejects.toThrow('Directory preview')
    const download = await readDirectory(source, kind, '7', async () => result)
    expect(download.songs).toHaveLength(1)
    expect(download.partial).toBe(true)
  }
})

it('does not page an endless radio, and expands only the matching drama and chart children', async () => {
  const mix = vi.fn(async () => ({ items: [], ...page(['one'], true) }))
  expect((await readDirectory('MG', 'radioId', '1', mix)).songs).toHaveLength(1)
  expect(mix).toHaveBeenCalledOnce()
  const group = (kind: string, source: string) =>
    ({
      items: ['a', 'b', 'b'].map((id) => ({ id, kind, source })),
      songs: [],
      more: false,
      bili: { chart: [{ mv: 'm2' }, { mv: 'unavailable' }, { mv: 'm1' }] }
    }) as unknown as Results
  const episode = (id: string, source: string) =>
    ({
      id,
      source,
      title: id,
      artist: '',
      album: '',
      duration: 30,
      format: source,
      remote: { id },
      video: source === 'BI'
    }) satisfies Local
  const me = await readDirectory('ME', 'artistId', 'artist', async (kind, id) =>
    kind === 'artistId'
      ? group('radio', 'ME')
      : { items: [], songs: [episode(id, 'ME'), episode('x', 'ME')], more: false }
  )
  expect(me.songs.map((t) => t.id)).toEqual(['a', 'x', 'b'])
  expect(me.duplicates).toBe(1)
  const bi = await readDirectory('BI', 'rankId', 'chart', async (kind, id) =>
    kind === 'rankId'
      ? group('playlist', 'BI')
      : {
          items: [],
          more: false,
          songs: [episode(id === 'a' ? 'm1' : 'm2', 'BI'), episode('remix', 'BI')]
        }
  )
  expect(bi.songs.map((t) => t.id)).toEqual(['m2', 'm1'])
  expect(bi.missing).toBe(1)
})

it('reserves space for numbered suffixes without splitting Unicode characters or using device names', () => {
  const stem = (title: string) => fileStem('{title}', { title, artist: '', id: '' })
  expect(stem('x'.repeat(149) + '🌍')).toBe('x'.repeat(149))
  expect(Buffer.byteLength(stem('音乐🎵'.repeat(100)) + ' (9999).flac')).toBeLessThan(256)
  expect(stem('COM² .wav')).toBe('_COM² .wav')
})
it('accepts only known destination modes and one kind of directory reference', () => {
  const req = { type: 'downloadDirectory', destination: 'subfolder', key: 'QQ-album-1' }
  expect(commandSchema.safeParse(req).success).toBe(true)
  expect(commandSchema.safeParse({ ...req, destination: '../' }).success).toBe(false)
  expect(commandSchema.safeParse({ ...req, ids: ['a'] }).success).toBe(false)
  expect(commandSchema.safeParse({ ...req, folder: 'foo' }).success).toBe(false)
  expect(commandSchema.safeParse({ ...req, key: undefined, ids: ['a'], name: '歌单' }).success).toBe(true)
})
it('keeps paths under the configured root, including restored jobs and existing junctions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lightmusic-dest-'))
  try {
    for (const input of [
      '..',
      'C:/Music',
      'NUL',
      'AUX.mp3',
      'COM¹',
      '.....',
      'a\\b',
      '曲目 '.repeat(100)
    ]) {
      const name = folderName(input)
      expect(downloadName(name)).toBe(name)
      expect(folderPath(dir, name)).toBe(join(dir, name))
    }
    await expect(checkFolder(dir, '../outside', true)).rejects.toThrow()
    await mkdir(join(dir, 'target'))
    await symlink(join(dir, 'target'), join(dir, 'link'), process.platform === 'win32' ? 'junction' : 'dir')
    await expect(checkFolder(dir, 'link', false)).rejects.toThrow()
    await expect(checkFolder(dir, 'link', true)).rejects.toThrow()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
