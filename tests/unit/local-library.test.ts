import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync, linkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { defaults, type Local } from '../../src/shared/model'
import { Library, publicInfo } from '../../src/main/library/library'
import { commandSchema } from '../../src/main/commands'
import { update } from '../../src/main/preferences/preferences'
import {
  compileRules,
  excluded,
  folderOptions,
  readIgnore,
  subfolder
} from '../../src/services/library/folderRules'
import { additions, matchReference, MetadataFill } from '../../src/main/library/metadataFill'
import { resolveLyrics } from '../../src/services/lyrics/songLyrics'
import { ask } from '../../src/main/decision'
import { songChannels } from '../../src/shared/sources'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn(async () => 'confirm') }))
let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lightmusic-catalog-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const local = (): Local => ({
  id: 'test',
  title: 'Aurora - Home',
  artist: '',
  album: '',
  path: join(dir, 'private.wav'),
  format: 'WAV',
  tagTitle: '',
  duration: 180
})
const hit: Local = {
  id: 'remote',
  source: 'QQ',
  title: 'Home',
  artist: 'Aurora',
  album: 'Songs',
  format: 'MP3',
  duration: 180,
  remote: { albumThumbUrl: 'https://y.gtimg.cn/music/x.jpg' }
}

it('keeps ignored subfolders inside their own root and rejects unexpected IPC input', () => {
  expect(subfolder(dir, dir)).toBeUndefined()
  expect(subfolder(dir, join(dir, '..', 'outside'))).toBeUndefined()
  expect(subfolder(dir, join(dir, 'album', 'demo'))).toBe('album/demo')
  expect(
    folderOptions({ watch: 'true', rules: '', ignored: ['../bad', '/abs', 'a/b', 'C:\\bad'] })
  ).toEqual({ watch: false, rules: '', ignored: ['a/b'] })
  const id = 'a'.repeat(64)
  expect(commandSchema.safeParse({ type: 'catalogWatch', enabled: true, id }).success).toBe(true)
  for (const c of [
    { type: 'catalogWatch', enabled: true, path: dir },
    { type: 'catalogIgnore', id: '../outside' },
    { type: 'catalogRules', id, rules: 'x'.repeat(8193) },
    { type: 'librarySettings', action: 'erase' }
  ])
    expect(commandSchema.safeParse(c).success).toBe(false)
  const p = { ...defaults }
  update(p, { localLyricsPriority: 'invalid', fillAlbum: 'yes' })
  expect(p.localLyricsPriority).toBe('local')
  expect(p.fillAlbum).toBe(false)
})
it('applies basename, scoped, nested and explicit ignores in the right order', async () => {
  const first = compileRules('# comment\n/demo/\n**/*.wav\ntrack-?.flac\nalbum/[0-9].mp3')
  expect(first('demo', true)).toBe(true)
  expect(first('release/demo', true)).toBeUndefined()
  expect(first('demo', false)).toBeUndefined()
  expect(first('release/track-a.flac', false)).toBe(true)
  expect(first('album/1.mp3', false)).toBe(true)
  const nested = compileRules('!keep.wav', 'album')
  expect(excluded('album/x.wav', false, [], [first, nested])).toBe(true)
  expect(excluded('album/keep.wav', false, [], [first, nested])).toBe(false)
  expect(excluded('album/keep.wav', false, [], [first, nested, compileRules('album/keep.wav')])).toBe(true)
  expect(excluded('album', true, ['album'], [compileRules('!album/')])).toBe(true)
  expect(() => compileRules('**'.repeat(200))).toThrow()
  expect(await readIgnore(dir)).toBeUndefined()
  const file = join(dir, '.foliaignore')
  writeFileSync(file, '\ufeff*.wav')
  expect(await readIgnore(dir)).toBe('*.wav')
  linkSync(file, join(dir, 'copy'))
  await expect(readIgnore(dir)).rejects.toThrow()
})
it('sends a single confirmed NetEase digest without a local path, restores additions and never writes tags',async()=>{
  const lib=new Library(dir)
  const t=local()
  writeFileSync(t.path!, 'sample')
  lib.add([t])
  lib.s.lists.find(l=>l.id==='local')!.ids=[t.id]
  const fill=new MetadataFill(lib,vi.fn(),()=>{})
  const fetcher=vi.fn(async (_url:string)=>Response.json({code:200,result:{songs:[
    {id:42,name:'Home',artists:[{name:'Aurora'}],album:{name:'Songs',picUrl:'https://p1.music.126.net/sample.jpg'},duration:180000}
  ]}}))
  vi.stubGlobal('fetch',fetcher)
  try {
    vi.mocked(ask).mockResolvedValueOnce('cancel')
    const run=()=>fill.matchOne(t,AbortSignal.timeout(3000),()=>true)
    expect(await run()).toBe('cancelled')
    expect(fetcher).not.toHaveBeenCalled()
    expect(await run()).toBe('updated')
    const sent=new URL(fetcher.mock.calls[0][0]).searchParams.get('songs')!
    expect(JSON.parse(sent)).toEqual([{title:'Home',artist:'Aurora',album:'',duration:180,persistId:'5e8ff9bf55ba3508199d22e984129be6'}])
    expect(t.localMatch?.album).toBe('Songs')
    expect(t.album).toBe('')
    await fill.request(true)
    expect(t.localMatch).toBeUndefined()
  } finally {vi.unstubAllGlobals()}
})

it('keeps raw tags separate from online additions, verifies the match, and restores after restart', async () => {
  const lib = new Library(dir)
  const t = local()
  lib.add([t])
  lib.s.lists.find((l) => l.id === 'local')!.ids = [t.id]
  update(lib.s.prefs, { fillArtist: true, fillTitle: true, fillAlbum: true, fillCover: true })
  const search = vi.fn(async (_q: string, source: string) => [
    source === 'QQ' ? { ...hit, title: 'Home (Live)' } : { ...hit, source }
  ])
  const fill = new MetadataFill(lib, search, () => {})
  vi.mocked(ask).mockResolvedValueOnce('cancel')
  await fill.request(false)
  expect(search).not.toHaveBeenCalled()
  await fill.request(false)
  await vi.waitFor(() => expect(fill.progress.state).toBe('done'))
  expect(search.mock.calls.map(([q, source]) => [q, source])).toEqual([
    ['Home Aurora', 'QQ'],
    ['Home Aurora', 'NC']
  ])
  expect(t.artist).toBe('')
  expect(t.title).toBe('Aurora - Home')
  expect(publicInfo(t)).toMatchObject({
    title: 'Home',
    artist: 'Aurora',
    album: 'Songs',
    cover: 'light://art/local-test'
  })
  expect(t.remote).toBeUndefined()
  lib.save()
  const next = new Library(dir)
  expect(next.s.tracks.test.artist).toBe('Aurora')
  const again = new MetadataFill(next, search, () => {})
  await again.request(true, new Set(['other']), ['artist'])
  expect(next.s.tracks.test.artist).toBe('Aurora')
  await again.request(true, new Set([t.id]), ['album'])
  expect(next.s.tracks.test).toMatchObject({ artist: 'Aurora', title: 'Home', album: '' })
  expect(next.data.test.localMatch?.cover).toBeTruthy()
  await again.request(true)
  expect(next.s.tracks.test).toMatchObject({ artist: '', title: 'Aurora - Home', album: '' })
  expect(next.data.test.localMatch).toBeUndefined()
})
it('drops late metadata responses after cancellation and never overwrites a tag or accepts an arbitrary image URL', async () => {
  const t = local()
  expect(matchReference({ ...t, title: 'Home' })).toBeUndefined()
  expect(matchReference({ ...t, title: 'Artist - C:\\private' })).toBeUndefined()
  expect(
    additions(
      { ...t, album: 'Existing', artist: 'Artist', tagTitle: 'Tagged' },
      { ...hit, remote: { albumThumbUrl: 'https://localhost/secret' } },
      { fillTitle: true, fillArtist: true, fillAlbum: true, fillCover: true }
    )
  ).toEqual({})
  const lib = new Library(dir)
  lib.add([t])
  lib.s.lists.find((l) => l.id === 'local')!.ids = [t.id]
  lib.s.prefs.fillAlbum = true
  let finish!: (tracks: Local[]) => void
  const pending = new Promise<Local[]>((resolve) => {
    finish = resolve
  })
  const fill = new MetadataFill(
    lib,
    () => pending,
    () => {}
  )
  await fill.request(false)
  fill.stop()
  finish([hit])
  await new Promise((r) => setImmediate(r))
  expect(fill.progress.state).toBe('stopped')
  expect(t.localMatch).toBeUndefined()
})
it('extends the provider list for a single confirmed batch and excludes wrong-source tracks and programs', async () => {
  const lib = new Library(dir)
  const t = local()
  lib.add([t])
  lib.s.lists.find(l => l.id === 'local')!.ids = [t.id]
  lib.s.prefs.fillAlbum = true
  const sources = ['QQ','NC',...songChannels.filter(id => id !== 'QQ' && id !== 'NC')]
  const search = vi.fn(async (_q: string, source: string) => {
    if (source === 'QQ') return [{...hit,source:'NC',album:'wrong-source'}]
    if (source === 'NC') return [{...hit,source,programId:'123',album:'program'}]
    if (source === sources.at(-1)) return [{...hit,source}]
    return []
  })
  const fill = new MetadataFill(lib, search, () => {})
  vi.mocked(ask).mockResolvedValueOnce('alternate')
  await fill.request(false)
  await vi.waitFor(() => expect(fill.progress.state).toBe('done'))
  expect(search.mock.calls.map(call => call[1])).toEqual(sources)
  expect(t.localMatch).toEqual({album:'Songs'})
  await fill.request(true)
  search.mockClear()
  await fill.request(false)
  await vi.waitFor(() => expect(fill.progress.state).toBe('done'))
  expect(search.mock.calls.map(call => call[1])).toEqual(['QQ','NC'])
  expect(t.localMatch).toBeUndefined()
  const fillOrder=['NC',sources.at(-1),'float',...sources.filter(id=>id!=='NC'&&id!==sources.at(-1))].join(',')
  update(lib.s.prefs,{fillOrder})
  for (const invalid of [fillOrder+',QQ','float,QQ,NC', 'QQ,QQ',fillOrder.replace('NC','unknown')]) {
    update(lib.s.prefs,{fillOrder:invalid})
    expect(lib.s.prefs.fillOrder).toBe(fillOrder)
  }
  search.mockClear()
  await fill.request(false)
  await vi.waitFor(()=>expect(fill.progress.state).toBe('done'))
  expect(search.mock.calls.map(call => call[1])).toEqual(['NC',sources.at(-1)])
  expect(t.localMatch).toEqual({album:'Songs'})
  await fill.request(true)
  search.mockClear()
  vi.mocked(ask).mockImplementationOnce(async () => {
    update(lib.s.prefs,{fillOrder:''})
    return 'confirm'
  })
  expect(await fill.request(false)).toMatch(/重新确认|Confirm again/)
  expect(search).not.toHaveBeenCalled()
})
it('pauses repeated failures and lets the user cancel during the pause', async () => {
  const lib = new Library(dir)
  const tracks = Array.from({ length: 4 }, (_, i) => ({ ...local(), id: 'failed-' + i }))
  lib.add(tracks)
  lib.s.lists.find((l) => l.id === 'local')!.ids = tracks.map((t) => t.id)
  lib.s.prefs.fillAlbum = true
  const search = vi.fn(async () => {
    throw Error('offline')
  })
  const fill = new MetadataFill(lib, search, () => {})
  await fill.request(false)
  try {
    await vi.waitFor(() => expect(fill.progress.resumeAt).toBeGreaterThan(Date.now()), { timeout: 3000 })
    expect(fill.progress.failed).toBe(3)
    expect(fill.progress.rate).toBeUndefined()
    // The settings view polls even when the transfer is backing off. Keep
    // the real pause above and advance only the sampling clock here.
    const afterWarmup = performance.now() + 10_000
    const clock = vi.spyOn(performance, 'now').mockReturnValue(afterWarmup)
    try {
      expect(fill.overview().matching.rate).toBeGreaterThan(0)
      clock.mockReturnValue(afterWarmup + 60_000)
      expect(fill.overview().matching.rate).toBe(0)
    } finally {
      clock.mockRestore()
    }
    expect(search).toHaveBeenCalledTimes(6)
  } finally {
    fill.stop()
  }
  expect(fill.progress.state).toBe('stopped')
  expect(fill.progress.resumeAt).toBeUndefined()
})
it('respects lyric priority, local-only mode, and falls back when online providers fail', async () => {
  const t = { ...local(), title: 'Home', artist: 'Aurora' }
  writeFileSync(join(dir, 'private.lrc'), '[00:01]local')
  const providers = {
    search: vi.fn(async () => [hit]),
    lyrics: vi.fn(async () => ({ lyric: '[00:01]online' }))
  }
  const get = (enabled: boolean, priority: string) =>
    resolveLyrics(t, enabled, new AbortController().signal, providers, priority)
  expect((await get(true, 'local'))?.lyric).toContain('local')
  expect((await get(false, 'online'))?.lyric).toContain('local')
  expect(providers.search).not.toHaveBeenCalled()
  expect((await get(true, 'online'))?.lyric).toContain('online')
  providers.search.mockRejectedValue(Error('offline'))
  expect((await get(true, 'online'))?.lyric).toContain('local')
})
