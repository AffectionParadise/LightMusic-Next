import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Local } from '../../src/shared/model'
import type { MatchSelection } from '../../src/shared/netease'
import { Library } from '../../src/main/library/library'
import { MetadataFill, matchSelection } from '../../src/main/library/metadataFill'
import { ask } from '../../src/main/decision'
import { matchNetEase } from '../../src/services/catalogue/neteaseDetails'
import { resolveLyrics } from '../../src/services/lyrics/songLyrics'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn(async () => 'confirm') }))
vi.mock('../../src/services/catalogue/neteaseDetails', () => ({ matchNetEase: vi.fn() }))

const onFile = '[00:02.00]embedded-fixture'
const onDisk = '[00:01.00]sidecar-fixture'
const fromProvider = '[00:03.00]provider-fixture'
const cover = 'https://p1.music.126.net/sample.jpg'
const candidate: Local = {
  id: 'nc-fixture', title: 'Sample', artist: 'Band', album: 'Remote album', source: 'NC', format: 'NC',
  duration: 200, remote: { id: '12', albumThumbUrl: cover, token: 'must-not-travel' }
}
const keep: MatchSelection = { metadata: 'keep', cover: 'keep', lyrics: 'keep' }
const providers = {
  search: vi.fn(async () => []),
  lyrics: vi.fn(async (_track: Local) => ({ lyric: fromProvider }))
}
const show = vi.fn()
let dir: string, lib: Library, t: Local, fill: MetadataFill
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn(async () => { throw Error('Unexpected network') }))
  vi.mocked(matchNetEase).mockResolvedValue([candidate])
  dir = mkdtempSync(join(tmpdir(), 'lightmusic-match-'))
  lib = new Library(dir)
  lib.s.prefs.onlineLyrics = true
  t = { id: 'file', path: join(dir, 'sample.flac'), title: 'Sample', tagTitle: 'Sample', artist: 'Band',
    album: '', format: 'FLAC', duration: 200, lyric: onFile, lyricKind: 'both', bytes: 4 }
  writeFileSync(t.path!, 'test')
  writeFileSync(join(dir, 'sample.lrc'), onDisk)
  lib.add([t])
  lib.s.lists.find(l => l.id === 'local')!.ids = [t.id]
  fill = new MetadataFill(lib, providers.search, vi.fn())
})
afterEach(() => {
  const sent = vi.mocked(fetch).mock.calls.length
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true, force: true })
  expect(sent).toBe(0)
})
const match = (options: Partial<MatchSelection>, live = () => true) =>
  fill.matchOne(t, AbortSignal.timeout(3000), live, { ...keep, ...options }, providers.lyrics, show)
const resolve = (allow = true) => resolveLyrics(t, allow, AbortSignal.timeout(3000), providers, 'online')

it('单曲补全按保留的发行版本核对封面，原始专辑和已补全专辑均受保护', async () => {
  t.album = 'Original release'
  expect(await match({ cover: 'online' })).toBe('unmatched')
  expect(t.localMatch).toBeUndefined()
  t.album = ''
  t.localMatch = { album: 'Original release' }
  expect(await match({ cover: 'online' })).toBe('unmatched')
  vi.mocked(matchNetEase).mockResolvedValueOnce([{ ...candidate, album: '' }])
  expect(await match({ cover: 'online' })).toBe('unmatched')
  expect(t.localMatch).toEqual({ album: 'Original release' })
  vi.mocked(matchNetEase).mockResolvedValueOnce([{ ...candidate, album: ' ORIGINAL RELEASE ' }])
  expect(await match({ cover: 'online' })).toBe('updated')
  expect(t.localMatch).toEqual({ album: 'Original release', cover })
})

it('单曲同时补专辑和封面时，先返回的未标注专辑图片不能抢占本次发行的封面', async () => {
  vi.mocked(matchNetEase).mockResolvedValueOnce([
    { ...candidate, album: '', remote: { albumThumbUrl: 'https://p1.music.126.net/unknown.jpg' } },
    { ...candidate, duration: 200.5 }
  ])
  expect(await match({ metadata: 'online', cover: 'online' })).toBe('updated')
  expect(t.localMatch).toEqual({ album: candidate.album, cover })
})

it('同源后续条目只能补同专辑封面，不改变首选录音的歌词资格', async () => {
  t.album = 'Original release'
  vi.mocked(matchNetEase).mockResolvedValueOnce([
    { ...candidate, restricted: true },
    { ...candidate, album: t.album, duration: 201.5, remote: { id: '13', albumThumbUrl: 'https://p1.music.126.net/second.jpg' } }
  ])
  expect(await match({ cover: 'online', lyrics: 'online' })).toBe('partial')
  expect(t.localMatch).toEqual({ cover: 'https://p1.music.126.net/second.jpg' })
  expect(t.localLyricMatchId).toBeUndefined()
  expect(providers.lyrics).not.toHaveBeenCalled()
})

it('combines original tags, matched cover and embedded lyrics, then changes only the lyric source', async () => {
  t.localMatch = { album: 'Previous lookup' }
  expect(await match({ metadata: 'imported', cover: 'online', lyrics: 'embedded' })).toBe('updated')
  expect(matchNetEase).toHaveBeenCalledTimes(1)
  expect(t.localMatch).toEqual({ cover })
  expect(t.album).toBe('')
  expect(t.lyric).toBe(onFile)
  expect((await resolve())?.lyric).toContain('embedded-fixture')
  expect(await match({ lyrics: 'sidecar' })).toBe('updated')
  expect((await resolve())?.lyric).toContain('sidecar-fixture')
  expect(t.localMatch).toEqual({ cover })
  expect(matchNetEase).toHaveBeenCalledTimes(1)
  expect(providers.lyrics).not.toHaveBeenCalled()
  expect(providers.search).not.toHaveBeenCalled()
  expect(readFileSync(t.path!, 'utf8')).toBe('test')
  expect(readFileSync(join(dir, 'sample.lrc'), 'utf8')).toBe(onDisk)
  const restored = new Library(dir)
  expect(restored.s.tracks.file.localLyricChoice).toBe('sidecar')
  expect(restored.data.file.localMatch).toEqual({ cover })
  restored.add([{ ...t, localLyricChoice: undefined }])
  expect(restored.s.tracks.file.localLyricChoice).toBe('sidecar')
  restored.add([{ ...t, localLyricChoice: undefined, bytes: 9 }])
  expect(restored.s.tracks.file.localLyricChoice).toBeUndefined()
  expect(await match({ cover: 'embedded', lyrics: 'automatic' })).toBe('updated')
  expect(t.localMatch).toBeUndefined()
  expect(t.localLyricChoice).toBeUndefined()
})

it('stores a verified lyric reference only, follows permission changes and falls back to local lyrics', async () => {
  expect(await match({ lyrics: 'online' })).toBe('updated')
  expect(t.localLyricMatchId).toBe('12')
  expect(lib.s.tracks.file).not.toHaveProperty('localLyricMatchId')
  const file = readFileSync(join(dir, 'library.json'), 'utf8')
  expect(file).not.toContain('provider-fixture')
  expect(file).not.toContain('must-not-travel')
  expect(show).toHaveBeenCalledWith({ lyric: fromProvider, matchedSource: 'NC' })
  expect((await resolve())?.lyric).toBe(fromProvider)
  expect(providers.lyrics.mock.calls.at(-1)?.[0]).not.toHaveProperty('path')
  expect(providers.lyrics).toHaveBeenCalledTimes(2)
  expect((await resolve(false))?.lyric).toContain('sidecar-fixture')
  expect(providers.lyrics).toHaveBeenCalledTimes(2)
  providers.lyrics.mockRejectedValueOnce(Error('offline'))
  expect((await resolve())?.lyric).toContain('sidecar-fixture')
  lib.s.prefs.onlineLyrics = false
  expect(await match({ lyrics: 'online' })).toBe('lyricsOff')
  expect(matchNetEase).toHaveBeenCalledTimes(1)
  expect(providers.search).not.toHaveBeenCalled()
})

it('preserves protected fields and previous lyrics on missing, restricted or failed choices', async () => {
  t.cover = 'light://art/embedded'
  t.localLyricChoice = 'embedded'
  t.artist = 'Band'
  providers.lyrics.mockRejectedValueOnce(Error('offline'))
  expect(await match({ metadata: 'online', cover: 'online', lyrics: 'online' })).toBe('partial')
  expect(t.localMatch).toEqual({ album: 'Remote album' })
  expect(t.localLyricChoice).toBe('embedded')
  expect(t.cover).toBe('light://art/embedded')
  expect(show).not.toHaveBeenCalled()
  vi.mocked(matchNetEase).mockResolvedValueOnce([{ ...candidate, restricted: true }])
  expect(await match({ lyrics: 'online' })).toBe('lyricsMissing')
  expect(providers.lyrics).toHaveBeenCalledTimes(1)
  rmSync(join(dir, 'sample.lrc'))
  expect(await match({ lyrics: 'sidecar' })).toBe('lyricsMissing')
  expect(t.localMatch).toEqual({ album: 'Remote album' })
  expect(t.localLyricChoice).toBe('embedded')
  expect((await resolve())?.lyric).toContain('embedded-fixture')
})

it('cancels stale choices, rejects unsafe IPC fields and rolls back a failed library write', async () => {
  expect(matchSelection.safeParse({ ...keep, lyrics: 'url' }).success).toBe(false)
  expect(matchSelection.safeParse({ ...keep, localLyricMatchId: '5' }).success).toBe(false)
  expect(matchSelection.safeParse({ ...keep, path: '/sample' }).success).toBe(false)
  vi.mocked(ask).mockResolvedValueOnce('cancel')
  expect(await match({ cover: 'online' })).toBe('cancelled')
  expect(await match({ lyrics: 'sidecar' }, () => false)).toBe('cancelled')
  expect(matchNetEase).not.toHaveBeenCalled()
  vi.mocked(matchNetEase).mockImplementationOnce(async () => {
    t.localMatch = { album: 'Manual' }
    return [candidate]
  })
  expect(await match({ metadata: 'online', cover: 'online' })).toBe('cancelled')
  vi.spyOn(lib, 'save').mockImplementation(() => { throw Error('read only') })
  await expect(match({ metadata: 'imported', lyrics: 'sidecar' })).rejects.toThrow('read only')
  expect(t.localMatch).toEqual({ album: 'Manual' })
  expect(t.localLyricChoice).toBeUndefined()
  expect(show).not.toHaveBeenCalled()
})
