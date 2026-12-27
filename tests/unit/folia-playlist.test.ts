import { lxCounterparts, lxSources } from '../../src/services/library/lxCounterparts'
import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Local } from '../../src/shared/model'
import { previewPlaylist, playlistContents, playlistLimit } from '../../src/services/library/foliaPlaylist'
import { exchangePlaylist } from '../../src/main/library/playlistFile'
import { Library } from '../../src/main/library/library'
import { Favorites } from '../../src/main/library/favorites'
import { commandSchema } from '../../src/main/commands'
import { canAttemptPlayback } from '../../src/shared/sources'

const dialog = vi.hoisted(() => ({ showOpenDialog: vi.fn(), showSaveDialog: vi.fn(), ask: vi.fn() }))
vi.mock('electron', () => ({ dialog, shell: {} }))
vi.mock('../../src/main/decision', () => ({ ask: dialog.ask }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  dialog.ask.mockReset()
})
const t: Local = {
  id: 'file', title: 'Song', artist: 'Artist', album: '', duration: 33,
  path: 'C:/private/Music/Artist/Song.flac', folder: 'Music/Artist', format: 'FLAC', bytes: 72
}
const online = (mediaId: string, providerId = 'netease', variant?: string) => ({
  source: 'online', song: {
    name: 'Online ' + mediaId, id: mediaId, durationMs: 24000, album: { name: 'Test', coverUrl: 'https://bad.test/key' },
    sourceRef: { kind: 'online', mediaId, providerId, variant, providerData: { access_token: 'private' } }
  }
})
const server = { source: 'navidrome', song: { name: 'Home' }, navidrome: { id: 'ab12', url: 'http://localhost/private' } }
const local = (path: string, fileSize?: number, durationMs?: number) => ({
  source: 'local', song: { name: 'Song' }, local: { path, fileSize, durationMs }
})
const file = (entries: unknown[], favorite = false) => JSON.stringify({
  format: 'folia-playlist', version: 1, playlist: { name: 'Mixed', favorite, entries, origin: { collectionData: { key: 'private' } } }
})

it('links unique LX counterparts by supported platform and native ID without changing or querying the originals', () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const hash = 'A3'.repeat(16)
  const nc: Local = { ...t, path:undefined, source:'NC', id:'nc', remote:{id:112}, noDownload:true }
  const qq: Local = { ...nc, source:'QQ', id:'qq', remote:{id:45, mid:'001AbCdE'}, restricted:true }
  const kg: Local = { ...nc, source:'KG', id:'kg', remote:{id:'10', hash} }
  const records = [nc,qq,kg]
  const saved = structuredClone(records)
  const code = file(['wy:112','tx:001AbCdE','kg:'+hash.toLowerCase(),'wy:112','tx:12345678','tx:001abcde']
    .map(id => online(id,'lxmusic')))
  const platforms = ['wy','tx','kg']
  const result = previewPlaylist(code, records, platforms)
  expect(result).toMatchObject({ linked:3, duplicates:1, snapshots:2, skipped:0 })
  for(const [i,track] of records.entries()) expect(result.tracks[i]).toBe(track)
  expect(previewPlaylist(code,records)).toMatchObject({linked:0,snapshots:5})
  expect(previewPlaylist(code,records,['wy'])).toMatchObject({linked:1,snapshots:4})
  const ambiguous = previewPlaylist(file([online('wy:112','lxmusic'),online('tx:001AbCdE','lxmusic','other'),
    online('tx:12345678','lxmusic'),online('kg:'+hash,'lxmusic')]),
    [...records,{ ...nc,id:'second' },{ ...qq,id:'numeric',remote:{id:'12345678'} }],platforms)
  expect(ambiguous).toMatchObject({linked:1,snapshots:3})
  expect(ambiguous.tracks.at(-1)).toBe(kg)
  expect(records).toEqual(saved)
  expect(request).not.toHaveBeenCalled()
})

it('keeps batch slots, original metadata and access flags for native IDs and LX IDs', () => {
  const hash = 'C8'.repeat(16)
  const nc:Local = {...t,path:undefined,source:'NC',id:'music',remote:{id:21},noDownload:true}
  const qq:Local = {...nc,id:'first',source:'QQ',remote:{id:17,mid:'AbCd1234'},restricted:true}
  const kg:Local = {...nc,id:'second',source:'KG',remote:{id:20,hash}}
  const ambiguous:Local = {...qq,id:'other',remote:{id:19,mid:'AbCd1234'}}
  const records=[qq,kg,nc,qq,{...qq,video:true},t,{...nc,missing:true},{...nc,title:''},
    {...qq,remote:{id:'11111111'}},{...qq,remote:{id:'11111111',songId:12}},
    {...kg,remote:{id:22,hash:'oops'}},{...nc,programId:'1'}]
  const platforms=['tx','kg']
  expect(lxSources(platforms)).toEqual(['QQ','KG'])
  const results=lxCounterparts(records,platforms)
  expect(results.map(r=>r?.id ?? null)).toEqual(['tx:AbCd1234','kg:'+hash.toLowerCase(),null,'tx:AbCd1234',
    null,null,null,null,null,'tx:11111111',null,null])
  expect(results[0]?.track).toBe(qq)
  expect(results[0]?.songId).toBe('17')
  const native=file([online('AbCd1234','qq'),online(hash,'kugou'),online('tx:AbCd1234','lxmusic')])
  const p=previewPlaylist(native,records.slice(0,3),platforms)
  expect(p).toMatchObject({linked:2,duplicates:1,snapshots:0})
  expect(p.tracks[0]).toBe(qq)
  expect(p.tracks[1]).toBe(kg)
  expect(previewPlaylist(native,[qq,kg],[]).linked).toBe(0)
  const other=Array.from({length:512},()=>({...nc,source:'KW'}))
  expect(previewPlaylist(native,[qq,...other,ambiguous],platforms)).toMatchObject({linked:0,skipped:1,snapshots:2})
})

it('restores mixed playlists in order, without network access, credentials or playback authority for snapshots', () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const raw = file([
    online('123'), local('OldRoot/Artist/Song.flac'), online('123', 'netease', 'live'),
    online('a', 'absent'), server, online('123')
  ])
  const p = previewPlaylist('\uFEFF' + raw, [t])
  expect(p).toMatchObject({ snapshots: 3, duplicates: 1, skipped: 0 })
  expect(p.tracks.map(track => track.source)).toEqual(['NC', undefined, 'Folia', 'Folia', 'Folia'])
  expect(p.tracks[0].noDownload).toBe(true)
  expect(p.tracks[1]).toBe(t)
  for (const row of p.tracks.slice(2)) {
    expect(canAttemptPlayback(row)).toBe(false)
    expect(row.remote).toBeUndefined()
    expect(row.restricted && row.noDownload).toBe(true)
  }
  const result = playlistContents('Mixed', true, p.tracks)
  expect(result.preferJson).toBe(true)
  expect(result.m3u.count).toBe(1)
  expect(result.folia.count).toBe(5)
  expect(result.folia.data).not.toMatch(/bad\.test|access_token|private|localhost|collectionData|C:/)
  const parsed = previewPlaylist(result.folia.data, [t])
  expect(parsed.favorite).toBe(true)
  expect(parsed.tracks.map(row => row.id)).toEqual(p.tracks.map(row => row.id))
  expect(request).not.toHaveBeenCalled()
})

it('matches moved local files by evidence and refuses stale or ambiguous matches and arbitrary paths', () => {
  const entry = (path: string, size?: number, ms?: number, library = [t]) =>
    previewPlaylist(file([local(path, size, ms)]), library).tracks
  expect(entry('music\\artist\\SONG.flac')).toEqual([t])
  expect(entry('Song.flac')).toEqual([])
  expect(entry('Renamed/Song.flac', undefined, 34500)).toEqual([t])
  expect(entry('Renamed/Song.flac', undefined, 34501)).toEqual([])
  expect(entry('music/artist/song.flac', 73, 40000)).toEqual([])
  expect(entry('../Music/Artist/Song.flac', 72)).toEqual([])
  expect(entry('https://invalid.test/Song.flac', 72)).toEqual([])
  const other = { ...t, id: 'file2', bytes: 21, path: 'D:/Other/Song.flac', folder: 'Other' }
  expect(entry('Song.flac', undefined, 33000, [t, other])).toEqual([])
  expect(entry('Song.flac', 72, 33000, [t, other])).toEqual([t])
  const localOnly = playlistContents('Local', false, [t])
  expect(localOnly.preferJson).toBe(false)
  expect(previewPlaylist(localOnly.m3u.data, [t]).tracks).toEqual([t])
})

it('keeps library restrictions and rejects conflicting IDs, incompatible formats and oversized input', () => {
  const existing = { ...t, id: 'orig', path: undefined, source: 'NC', remote: { id: '9' }, restricted: true }
  const mismatched = online('99')
  mismatched.song.id = '100'
  const result = previewPlaylist(file([online('9'), mismatched, online('http://bad/1'), null]), [existing])
  expect(result.tracks[0]).toBe(existing)
  expect(result.skipped).toBe(3)
  expect(() => previewPlaylist(file([]).replace('"version":1', '"version":2'), [])).toThrow()
  expect(() => previewPlaylist(file(new Array(20001).fill(null)), [])).toThrow()
  expect(() => previewPlaylist(file([]) + ' '.repeat(playlistLimit), [])).toThrow()
  expect(commandSchema.safeParse({ type: 'playlistFile', action: 'import', path: 'example' }).success).toBe(false)
  expect(commandSchema.safeParse({ type: 'playlistFile', action: 'export', list: 'liked' }).success).toBe(true)
})

it('offers preview, cancel, create, append, favorite, rollback and private re-export using a temporary library', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-folia-list-'))
  try {
    const lib = new Library(dir)
    lib.s.prefs.language = 'en'
    const favorites = new Favorites(lib, vi.fn())
    const input = join(dir, 'input.json')
    const output = join(dir, 'output.folia-playlist.json')
    const run = (id?: string) => exchangePlaylist(id
      ? { type: 'playlistFile', action: 'export', list: id }
      : { type: 'playlistFile', action: 'import' },
    {} as Electron.BrowserWindow, lib, favorites, vi.fn())
    dialog.showOpenDialog.mockResolvedValue({ filePaths: [input] })
    dialog.showSaveDialog.mockResolvedValue({ filePath: output })
    await writeFile(input, file([online('18'), server]))
    dialog.ask.mockResolvedValueOnce('cancel')
    expect(await run()).toBe('')
    expect(Object.keys(lib.data)).toHaveLength(0)
    lib.add([{...t,id:'original',path:undefined,source:'NC',remote:{id:'112'}}])
    lib.s.lxSource = { name:'fixture',version:'1',enabled:true,providers:['wy'] }
    await writeFile(input,file([online('wy:112','lxmusic')]))
    dialog.ask.mockImplementationOnce(async () => {
      lib.s.lxSource = undefined
      return 'confirm'
    })
    expect(await run()).toMatch(/LX script changed/)
    expect(lib.s.lists.some(list => list.title === 'Mixed')).toBe(false)
    await writeFile(input, file([online('18'), server]))
    dialog.ask.mockResolvedValueOnce('confirm')
    expect(await run()).toBe('Created Mixed')
    const id = lib.s.lists.find(l => l.title === 'Mixed')!.id
    await writeFile(input, file([server, online('19')]))
    dialog.ask.mockResolvedValueOnce('alternate')
    expect(await run()).toBe('Merged Mixed')
    const restored = new Library(dir)
    expect(restored.s.lists.find(l => l.id === id)?.ids).toHaveLength(3)
    expect(Object.values(restored.data).some(t => t.foliaRef?.mediaId === 'ab12')).toBe(true)
    dialog.ask.mockResolvedValueOnce('confirm')
    expect(await run(id)).toMatch(/Exported 3/)
    expect(JSON.parse(await readFile(output, 'utf8')).playlist.entries).toHaveLength(3)
    expect(dialog.ask).toHaveBeenLastCalledWith(expect.objectContaining({ confirm: 'Folia JSON' }))
    await writeFile(input, file([online('19')], true))
    dialog.ask.mockResolvedValueOnce('confirm')
    expect(await run()).toMatch(/Merged/)
    expect(lib.s.lists.find(l => l.id === 'liked')?.ids).toHaveLength(1)
    favorites.reset()
    const before = JSON.stringify([lib.data, lib.s.lists, lib.s.tracks])
    await writeFile(input, file([online('20')]))
    dialog.ask.mockResolvedValueOnce('alternate')
    vi.spyOn(lib, 'save').mockImplementationOnce(() => { throw Error('disk full') })
    expect(await run()).toMatch(/rolled back/)
    expect(JSON.stringify([lib.data, lib.s.lists, lib.s.tracks])).toBe(before)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
