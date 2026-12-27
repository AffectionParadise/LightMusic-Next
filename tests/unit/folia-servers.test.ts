import { expect, it, vi } from 'vitest'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type RequestListener, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dialog, type BrowserWindow } from 'electron'
import { ask } from '../../src/main/decision'
import { Accounts } from '../../src/main/integrations/accounts'
import {
  exportFolia, foliaFingerprints, foliaRecord, foliaVisual, foliaVisualData, mappedThemes,
  paletteTheme, readFolia
} from '../../src/main/integrations/foliaArchive'
import { bucketSummary, FoliaMirror, type ReadThemes } from '../../src/main/integrations/foliaMirror'
import { navidrome, structuredLyrics } from '../../src/main/integrations/navidrome'
import { syncThemeLibrary } from '../../src/main/integrations/syncThemeLibrary'
import { validConnectionAction, type LibraryView } from '../../src/shared/connections'
import catalog from '../../src/shared/catalog.json'
import { empty, type Local } from '../../src/shared/model'

vi.mock('electron', () => ({ dialog: { showSaveDialog: vi.fn(), showOpenDialog: vi.fn() }, safeStorage: {} }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn(async () => 'cancel') }))

// An OS-assigned port can be blocked by Fetch. Check before attaching any
// fixture or sending a business request, so a mutation can never be replayed.
async function checkedLoopback(server: Server, probe: typeof fetch = fetch) {
  for (let attempt = 0; ; attempt++) {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw Error('loopback unavailable')
    const base = 'http://127.0.0.1:' + addr.port
    const ready: RequestListener = (_, res) => res.writeHead(204).end()
    server.once('request', ready)
    try {
      const r = await probe(base, { method: 'HEAD', redirect: 'error' })
      if (r.status !== 204) throw Error('loopback probe failed')
      return base
    } catch (e) {
      if (attempt >= 3 || !(e instanceof TypeError) || !(e.cause instanceof Error) || e.cause.message !== 'bad port')
        throw e
      await new Promise<void>(resolve => server.close(() => resolve()))
    } finally {
      server.off('request', ready)
    }
  }
}

it('rebinds only a Fetch-blocked loopback port before running the fixture', async () => {
  const server = createServer()
  try {
    const probe = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('fetch failed', { cause: Error('bad port') }))
      .mockImplementation(fetch)
    const base = await checkedLoopback(server, probe)
    expect(probe.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(server.listenerCount('request')).toBe(0)
    const handler = vi.fn<RequestListener>((_, res) => res.end('fixture'))
    server.on('request', handler)
    expect(await (await fetch(base)).text()).toBe('fixture')
    expect(handler).toHaveBeenCalledOnce()
  } finally {
    server.closeAllConnections()
    server.close()
  }
  const failed = createServer()
  const offline = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed', { cause: Error('offline') }))
  try {
    await expect(checkedLoopback(failed, offline)).rejects.toThrow('fetch failed')
    expect(offline).toHaveBeenCalledOnce()
  } finally {
    failed.close()
  }
})

async function loopback(handler: RequestListener, run: (base: string, profile: string) => Promise<void>) {
  const profile = await mkdtemp(join(tmpdir(), 'lightmusic-fixture-'))
  const server = createServer()
  try {
    const base = await checkedLoopback(server)
    server.on('request', handler)
    await run(base, profile)
  } finally {
    server.closeAllConnections()
    server.close()
    await rm(profile, { recursive: true, force: true })
  }
}

const song = { title: 'Demo', id: 's1', artist: 'Host', duration: 2, album: 'Demo album' }

it('checks all server writes, duplicate positions, ownership and stale confirmations against a loopback service', async () => {
  const list = { id: 'mine', name: 'Original', owner: 'demo', entry: [song, { ...song, id: 's2' }, song] }
  const other = { ...list, id: 'other', owner: 'stranger' }
  const lists = [list, other]
  const writes: string[] = []
  let star = false
  await loopback((req, res) => {
    const { pathname, searchParams: p } = new URL(req.url!, 'http://localhost')
    const method = pathname.slice(6, -5)
    if (method === 'star' || method === 'unstar') star = method === 'star'
    else if (method === 'createPlaylist') lists.push({ ...list, id: 'new', name: p.get('name')!, entry: [] })
    else if (method === 'deletePlaylist' && p.get('id') === 'mine') lists.shift()
    else if (method === 'updatePlaylist' && p.get('playlistId') === 'mine') {
      if (p.get('name')) list.name = p.get('name')!
      if (p.get('songIdToAdd') === song.id) list.entry.push(song)
      if (p.has('songIndexToRemove')) list.entry.splice(Number(p.get('songIndexToRemove')), 1)
    }
    if (['star', 'unstar', 'createPlaylist', 'deletePlaylist', 'updatePlaylist'].includes(method)) writes.push(method)
    const body = { searchResult3: { song: [song] }, playlists: { playlist: lists },
      playlist: lists.find(l => l.id === p.get('id')), starred2: { song: star ? [song] : [] } }
    res.end(JSON.stringify({ 'subsonic-response': { status: 'ok', ...body } }))
  }, async (address, profile) => {
    const account = new Accounts(profile, () => empty().prefs, vi.fn(), vi.fn())
    await account.run({ type: 'connect', target: 'navidrome', username: 'demo', secret: 'fixture', address, remember: false })
    const view = account.view.navidrome
    const browse = (view: LibraryView, value = '') => account.run({ type: 'library', view, value, page: 0 })
    await expect(account.run({ type: 'serverStar', song: 'unknown', value: true })).rejects.toThrow('badData')
    for (const value of [true, true, false]) {
      await account.run({ type: 'serverStar', song: song.id, value })
      expect(view.items?.[0].starred).toBe(value)
    }
    expect(writes).toEqual(['star', 'unstar'])
    await account.run({ type: 'serverTargets' })
    expect(view.owned).toEqual([{ id: 'mine', name: 'Original' }])
    await expect(account.run({ type: 'serverAdd', playlist: 'other', song: song.id })).rejects.toThrow()
    await account.run({ type: 'serverAdd', playlist: 'mine', song: song.id })
    expect(list.entry).toHaveLength(4)
    await account.run({ type: 'serverCreate', name: 'Second' })
    expect(view.library?.entries.some(t => t.title === 'Second')).toBe(true)
    await browse('playlist', 'mine')
    expect(view.items?.map(t => t.index)).toEqual([0, 1, 2, 3])
    await account.run({ type: 'serverRename', playlist: 'mine', name: 'Renamed' })
    expect(view.library?.title).toBe('Renamed')
    const remove = { type: 'serverRemove' as const, playlist: 'mine', song: song.id, index: 2 }
    expect(validConnectionAction(remove)).toBe(true)
    expect(validConnectionAction({ ...remove, index: -1 })).toBe(false)
    expect(validConnectionAction({ ...remove, url: 'other' })).toBe(false)
    await account.run(remove)
    expect(list.entry).toHaveLength(4)
    vi.mocked(ask).mockResolvedValueOnce('confirm')
    await account.run(remove)
    expect(list.entry.map(t => t.id)).toEqual(['s1', 's2', 's1'])
    vi.mocked(ask).mockImplementationOnce(async () => {
      list.entry.reverse()
      list.name = 'Concurrent update'
      return 'confirm'
    })
    await expect(account.run(remove)).rejects.toThrow('busy')
    await browse('playlist', 'mine')
    vi.mocked(ask).mockResolvedValueOnce('confirm')
    await account.run({ type: 'serverDelete', playlist: 'mine' })
    expect(lists.map(t => t.id)).toEqual(['other', 'new'])
    expect(writes).toEqual(['star', 'unstar', 'updatePlaylist', 'createPlaylist', 'updatePlaylist',
      'updatePlaylist', 'deletePlaylist'])
  })
})

it('reports actual advances once per session and excludes pauses, seeks and private playback', async () => {
  const { ServerPlayback } = await import('../../src/main/integrations/serverPlayback')
  const send = vi.fn(async () => {})
  const state = empty()
  const report = new ServerPlayback(key => key === 'nav' ? 'song' : undefined, send, vi.fn())
  state.current = 'first'
  state.queue = [{ id: 'nav', key: 'first' }]
  state.duration = 30
  state.playing = true
  const clock = (now: number, t: number) => { state.time = t; report.tick(state, now * 1000) }
  clock(0, 0)
  clock(1, 1)
  clock(2, 26)
  state.playing = false
  clock(3, 26)
  state.playing = true
  clock(30, 0)
  expect(send).toHaveBeenCalledTimes(1)
  for (let i = 1; i < 22; i++) clock(30 + i, i)
  expect(send).toHaveBeenNthCalledWith(1, 'song', false, expect.any(AbortSignal))
  expect(send).toHaveBeenNthCalledWith(2, 'song', true, expect.any(AbortSignal))
  state.session++
  state.privateSession = true
  clock(60, 0)
  clock(61, 1)
  expect(send).toHaveBeenCalledTimes(2)
})

it('serves approved rows through the current server without a download or a transferable stream URL', async () => {
  let mode = 'audio'
  let allowed = true
  const ranges: string[] = []
  const data = Buffer.from('RIFF0000WAVEfmt 12345678')
  await loopback((req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    const method = url.pathname.slice(6, -5)
    if (method === 'stream') {
      ranges.push(String(req.headers.range ?? ''))
      if (url.searchParams.get('id') !== 's1' || !url.searchParams.get('t')) return res.writeHead(403).end()
      if (mode === 'offline') return req.socket.destroy()
      if (mode === 'error') return res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}')
      if (mode === 'redirect') return res.writeHead(302, { Location: '/forbidden' }).end()
      if (mode === 'denied') return res.writeHead(403).end()
      res.setHeader('Content-Type', 'audio/wav')
      res.setHeader('Set-Cookie', 'ignored=private')
      if (req.headers.range) {
        res.setHeader('Content-Range', 'bytes ' + (mode === 'mismatch' ? 0 : 4) + '-7/' + data.length)
        return res.writeHead(206).end(data.subarray(4, 8))
      }
      return res.end(data)
    }
    const reply = method === 'search3' ? { searchResult3: { song: [song] } } :
      method === 'getUser' ? { user: { username: 'test', downloadRole: false, streamRole: allowed } } : {}
    res.end(JSON.stringify({ 'subsonic-response': { status: 'ok', ...reply } }))
  }, async (address, profile) => {
    const add = vi.fn()
    let track: Local | undefined
    const accounts = new Accounts(profile, () => empty().prefs, vi.fn(), add, async t => { track = t })
    const connect = () => accounts.run({
      type: 'connect', target: 'navidrome', remember: false, username: 'test', secret: 'fixture', address
    })
    await connect()
    const action = { type: 'listen' as const, value: song.id }
    expect(validConnectionAction(action)).toBe(true)
    expect(validConnectionAction({ ...action, address })).toBe(false)
    expect(validConnectionAction({ ...action, value: '' })).toBe(false)
    await expect(accounts.run({ ...action, value: 'other' })).rejects.toThrow('badData')
    await accounts.run(action)
    expect(track).toMatchObject({ noDownload: true, title: 'Demo', format: 'Navidrome' })
    expect(JSON.stringify(track)).not.toMatch(/fixture|127\.0\.0\.1|s1"|"path"/)
    const read = (range?: string) => accounts.stream(track!.id, new Request('https://example.invalid/', {
      headers: range ? { Range: range } : {}
    }))
    expect((await read('bytes=4-7,10-11')).status).toBe(416)
    const complete = await read()
    expect(complete.headers.get('set-cookie')).toBeNull()
    expect(complete.headers.get('cache-control')).toBe('no-store')
    expect(Buffer.from(await complete.arrayBuffer())).toEqual(data)
    const part = await read('bytes=4-7')
    expect(part.status).toBe(206)
    expect(Buffer.from(await part.arrayBuffer())).toEqual(data.subarray(4, 8))
    expect(ranges).toEqual(['', 'bytes=4-7'])
    for (mode of ['mismatch', 'error', 'redirect', 'offline']) expect((await read('bytes=4-7')).status).toBe(502)
    mode = 'denied'
    expect((await read()).status).toBe(403)
    mode = 'audio'
    expect((await read()).status).toBe(200)
    await accounts.run({ type: 'disconnect', target: 'navidrome' })
    expect((await read()).status).toBe(403)
    await connect()
    expect((await read()).status).toBe(403)
    allowed = false
    await connect()
    await expect(accounts.run(action)).rejects.toThrow('auth')
    expect(add).not.toHaveBeenCalled()
  })
})
const line = { kind: 'main', synced: true, offset: -25, line: [{ start: 1250, value: 'Demo' }] }
const translated = { kind: 'translation', line: [{ start: 1225, value: '测试' }] }

it('reads all Navidrome pages on loopback, validates detail targets and observes explicit download denial', async () => {
  const calls: string[] = []
  let permitted = false
  const album = { name: 'Demo album', id: 'a' }
  await loopback((req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    const method = url.pathname.slice(6, -5)
    const q = url.searchParams
    calls.push(method)
    if (!q.has('s') || !q.has('t') || q.has('p') || q.get('u') !== 'test') {
      res.writeHead(403).end()
      return
    }
    if (method === 'getCoverArt') {
      res.end(Buffer.from('89504e470d0a1a0a', 'hex'))
      return
    }
    if (method === 'download') {
      // Two seconds of synthetic mono silence.
      const bytes = Buffer.alloc(44 + 32000)
      bytes.write('RIFF')
      bytes.writeUInt32LE(bytes.length - 8, 4)
      bytes.write('WAVEfmt ', 8)
      bytes.writeUInt32LE(16, 16)
      bytes.writeUInt16LE(1, 20)
      bytes.writeUInt16LE(1, 22)
      bytes.writeUInt32LE(8000, 24)
      bytes.writeUInt32LE(16000, 28)
      bytes.writeUInt16LE(2, 32)
      bytes.writeUInt16LE(16, 34)
      bytes.write('data', 36)
      bytes.writeUInt32LE(32000, 40)
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': bytes.length })
      res.end(bytes)
      return
    }
    const replies: Record<string, unknown> = {
      ping: { version: '1.16.1', type: 'navidrome', serverVersion: 'demo' },
      getUser: { user: { username: 'test', downloadRole: permitted, streamRole: true } },
      getOpenSubsonicExtensions: { openSubsonicExtensions: [{ name: 'songLyrics' }] },
      getMusicFolders: { musicFolders: { musicFolder: [{ name: 'Folder' }] } },
      search3: { searchResult3: {
        song: q.get('songOffset') === '24' ? [song] : Array.from({ length: 25 }, (_, i) => ({ ...song, id: 's' + i })),
        artist: [{ id: 'p', name: 'Host' }], album: [album]
      } },
      getArtist: { artist: { id: 'p', name: 'Host', album: [album] } },
      getAlbum: { album: { ...album, coverArt: 'cover', song: [song] } },
      getPlaylists: { playlists: { playlist: [{ name: 'Demo list', id: 'l' }] } },
      getPlaylist: { playlist: { name: 'Demo list', id: 'l', entry: [song] } },
      getAlbumList2: { albumList2: { album: [{ ...album, name: q.get('type') }] } },
      getStarred2: { starred2: { song: [song] } },
      getRandomSongs: { randomSongs: { song: [song] } },
      getLyricsBySongId: { lyricsList: { structuredLyrics: [line, translated] } }
    }
    res.end(JSON.stringify({ 'subsonic-response': { status: 'ok', ...Object(replies[method]) } }))
  }, async (address, profile) => {
    const add = vi.fn()
    const accounts = new Accounts(profile, () => empty().prefs, vi.fn(), add)
    const connect = () => accounts.run({
      type: 'connect', target: 'navidrome', remember: false, username: 'test', secret: 'fixture', address
    })
    await connect()
    const view = accounts.view.navidrome
    const browse = (v: LibraryView, value = '', page = 0) => accounts.run({ type: 'library', page, view: v, value })
    expect(view.server).toMatchObject({ download: false, stream: true, folders: ['Folder'], extensions: ['songLyrics'] })
    expect(view.items).toHaveLength(24)
    expect(view.library?.more).toBe(true)
    await browse('songs', '', 1)
    expect(view.items).toEqual([song])
    await expect(browse('album', 'guess')).rejects.toThrow('invalid')
    expect(calls).not.toContain('getAlbum')
    await browse('artists', 'Host')
    await browse('artist', 'p')
    await browse('album', 'a')
    expect(view.library?.cover).toMatch(/^data:image\/png;base64,/)
    expect(view.items).toEqual([song])
    await accounts.run({ type: 'libraryBack' })
    expect(view.library?.title).toBe('Host')
    await accounts.run({ type: 'libraryBack' })
    expect(view.canGoBack).toBe(false)
    await browse('albums', 'Demo')
    expect(view.library?.entries[0].id).toBe('a')
    for (const v of ['newest', 'recent', 'alphabeticalByName'] as const) {
      await browse(v)
      expect(view.library?.entries[0].title).toBe(v)
    }
    await browse('playlists', 'demo')
    await browse('playlist', 'l')
    expect(view.items).toEqual([{ ...song, index: 0 }])
    for (const v of ['starred', 'random'] as const) {
      await browse(v)
      expect(view.items).toEqual([v === 'starred' ? { ...song, starred: true } : song])
    }
    await expect(accounts.run({ type: 'import', value: 's1' })).rejects.toThrow('auth')
    expect(calls).not.toContain('download')
    permitted = true
    await connect()
    await accounts.run({ type: 'import', value: 's1' })
    expect(add).toHaveBeenCalledWith(expect.any(String), {
      ...song, lyric: '[00:01.225]Demo', translation: '[00:01.225]测试'
    })
    expect(calls).not.toContain('getLyrics')
    expect(JSON.stringify(accounts.view)).not.toMatch(/fixture|\/rest\//)
    accounts.stop()
  })
})

it('rejects invalid IPC pages, keeps v2 word timing and falls back to text on old servers', async () => {
  const request = { type: 'library', view: 'albums', value: '', page: 0 }
  expect(validConnectionAction(request)).toBe(true)
  for (const page of [-1, 2.5, 1000, NaN]) expect(validConnectionAction({ ...request, page })).toBe(false)
  expect(validConnectionAction({ ...request, view: 'write' })).toBe(false)
  const cueLine = [
    { index: 0, agentId: 'echo', cue: [{ start: 800, value: 'echo' }] },
    { index: 0, agentId: 'stage', cue: [{ start: 900, value: 'A ' }, { start: 990, end: 1000, value: 'B' }] }
  ]
  expect(structuredLyrics([{ ...line, agents: [{ id: 'stage', role: 'main' }], cueLine }, translated])).toEqual({
    lyric: '[00:00.875]<00:00.875>A <00:00.965>B<00:00.975>', translation: '[00:01.225]测试'
  })
  expect(structuredLyrics([{ synced: false, line: [{ value: 'demo' }] }])).toEqual({ lyric: 'demo' })
  expect(structuredLyrics([{}, { line: [{}] }])).toEqual({})
  const client = navidrome(async method => Response.json({
    'subsonic-response': method === 'getLyrics' ? { status: 'ok', lyrics: { value: 'Old' } } : { status: 'failed' }
  }), new AbortController().signal)
  expect(await client.lyrics(song)).toEqual({ lyric: 'Old' })
})

const track: Local = { ...song, format: 'FLAC', source: 'QQ', remote: { mid: 'abc.3' } }
const primary = 'qq:id:abc.3'
const metadata = 'qq|demo|host|0'
const first = { ...foliaRecord(primary, catalog.themes[0]), source: 'auto' as const, updatedAt: '2025-01-01T00:00:00Z' }
const second = { ...first, fingerprint: 'netease:id:22', updatedAt: '2025-02-02T00:00:00Z' }
const manifest = (rows: typeof first[]) => ({ schemaVersion: 1, bucketCount: 256, buckets: bucketSummary(rows) })

it('prioritizes source IDs, rejects ambiguous matches and preserves original revisions until edited', () => {
  expect(foliaFingerprints(track)).toEqual([primary, metadata])
  expect(foliaFingerprints({ ...track, source: undefined, remote: { navidrome: true } }))
    .toEqual(['navidrome|demo|host|0'])
  expect(foliaFingerprints({ ...track, video: true })).toEqual([])
  const fallback = { ...second, fingerprint: metadata }
  expect(mappedThemes([fallback, first], [track])[0].record).toEqual(first)
  expect(mappedThemes([first, fallback], [track])[0].record).toEqual(first)
  expect(mappedThemes([fallback], [track, { ...track, id: 'b' }])).toEqual([])
  const theme = paletteTheme(first, false)
  expect(foliaRecord(primary, theme)).toMatchObject({ source: 'auto', updatedAt: first.updatedAt })
  theme.colors.accent = '#123456'
  expect(foliaRecord(primary, theme).source).toBe('edited')
})

it('round trips compatible presentation fields without leaking credentials or changing unrelated remote settings', () => {
  const p = empty().prefs
  p.style = 'nebbia'
  p.foliaDisplay = { ...p.foliaDisplay, pool: ['nebbia', 'tune'], background: 'monet',
    backgrounds: { monet: { backgroundBlurPx: 3 }, latent: { meshSpeed: 1 }, nomand: { asciiScale: 2 }, sora: { blank: true } },
    rows: 'current+next', upcoming: false, harmony: false, content: 'translation',
    fonts:{lyricsFontStyle:'mono',lyricsFontWeight:510,lyricsFontFallbackFamilies:['Noto Serif'],
      subtitleFontStyle:'serif',subtitleFontInheritsLyrics:false,subtitleFontWeight:680,subtitleFontFamily:'Face B'},
    subtitleScale:1.25,subtitleOpacity:0.65,shapes:false,vignette:false,coverColor:true,icons:false,keywords:false }
  p.foliaProfiles = { nebbia: { beatEffects: { 'nebbia.test': { on: true, strength: 0.3, parts: { dot: 0.6 } } } } }
  const existing = { active: 'legacy', monetBackgroundTuning: { backgroundSource: 'remote-only' },
    smartBeat: { enabled: true, effects: { 'other.test': { on: false }, 'nebbia.test': { extra: true, parts: { hidden: 1 } } } } }
  const data = foliaVisualData(p, existing)
  expect(data).toMatchObject(existing)
  expect(data).toMatchObject({
    showHarmonySubtitle: false, subtitleOverlayLayout: 'current+next|only',
    smartBeat: { effects: { 'nebbia.test': { parts: { dot: 0.6 } } } }
  })
  const zip = readFolia(exportFolia(p, [first]))
  expect(foliaVisual(empty().prefs, zip.settings)).toMatchObject({
    foliaDisplay: p.foliaDisplay, foliaProfiles: p.foliaProfiles
  })
  expect(JSON.stringify(zip)).not.toMatch(/legacy|other\.test|remote-only/)
  const unsafe = {
    visualizerMode: 'nebbia', monetBackgroundTuning: {
      backgroundSource: 'private', apiKey: 'never', backgroundLayout: 'https://invalid.example/', backgroundWash: 0.7
    }
  }
  expect(foliaVisual(empty().prefs, { schemaVersion: 1, data: unsafe }).foliaDisplay?.backgrounds)
    .toEqual({ monet: { backgroundWash: 0.7 } })
})

it('confirms visual direction and rejects a changed server snapshot before writing settings', async () => {
  const stored = { schemaVersion: 1, data: { visualizerMode: 'tune', followSystemTheme: true, showHarmonySubtitle: false } }
  let changing = false
  let version = 0
  const uploads: unknown[] = []
  await loopback(async (req, res) => {
    if (req.url === '/settings' && req.method === 'GET') {
      if (changing) version++
      res.end(JSON.stringify({ ...stored, updatedAt: new Date(202500000 + version).toISOString() }))
    } else {
      if (req.method === 'PUT') {
        const chunks = []
        for await (const chunk of req) chunks.push(chunk)
        uploads.push(JSON.parse(Buffer.concat(chunks).toString()))
      }
      res.end(JSON.stringify({ ok: true }))
    }
  }, async (address, profile) => {
    const p = empty().prefs
    p.style = 'nebbia'
    const apply = vi.fn()
    const connection = new Accounts(profile, () => p, apply, vi.fn())
    await connection.run({ type: 'connect', target: 'sync', address, secret: 'fixture', remember: false })
    await connection.run({ type: 'pull' })
    expect(apply).not.toHaveBeenCalled()
    vi.mocked(ask).mockResolvedValueOnce('confirm')
    await connection.run({ type: 'pull' })
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({
      style: 'tune', foliaDisplay: expect.objectContaining({ harmony: false })
    }))
    changing = true
    vi.mocked(ask).mockResolvedValueOnce('confirm')
    await expect(connection.run({ type: 'push' })).rejects.toThrow('busy')
    expect(uploads).toEqual([])
    changing = false
    vi.mocked(ask).mockResolvedValueOnce('confirm')
    await connection.run({ type: 'push' })
    expect(uploads).toMatchObject([{ data: { visualizerMode: 'nebbia', followSystemTheme: true } }])
    expect(JSON.stringify(uploads)).not.toContain('fixture')
    connection.stop()
  })
})

it('validates all changed buckets before replacing the last complete snapshot and handles deletions', async () => {
  const cache = new FoliaMirror()
  let records = [first, second]
  const requests: number[][] = []
  let incomplete = false
  const read: ReadThemes = async (name, body) => {
    if (name === 'themes/manifest') return manifest(records)
    const { bucketIds } = body as { bucketIds: number[] }
    requests.push(bucketIds)
    return { themes: incomplete ? [] : records.filter(t => bucketIds.some(i => bucketSummary([t])[i].count)) }
  }
  expect(await cache.refresh(read)).toEqual([first, second])
  expect(await cache.refresh(read)).toEqual([first, second])
  expect(requests).toHaveLength(1)
  const revision = { ...second, updatedAt: '2025-03-01T00:00:00Z' }
  records = [first, revision]
  incomplete = true
  await expect(cache.refresh(read)).rejects.toThrow('badData')
  incomplete = false
  expect(await cache.refresh(read)).toEqual([first, revision])
  expect(requests[1]).toHaveLength(1)
  expect(requests[1]).toEqual(requests[2])
  records = []
  expect(await cache.refresh(read)).toEqual([])
  expect(requests).toHaveLength(3)
})

it('reads legacy paged libraries and rejects a cursor cycle', async () => {
  const cache = new FoliaMirror()
  const read: ReadThemes = async (name, body) => name === 'themes/manifest' ? null :
    (body as { cursor: string }).cursor ? { themes: [second] } : { themes: [first], cursor: 'next' }
  expect(await cache.refresh(read)).toEqual([first, second])
  await expect(cache.refresh(async name => name === 'themes/manifest' ? null : { themes: [], cursor: 'again' }))
    .rejects.toThrow('badData')
})

it('requires approval, reuses unmatched records in-session and writes a sanitized combined ZIP without any server writes', async () => {
  const requests: string[] = []
  const extra = structuredClone(second)
  extra.theme.dark.wordColors = [{ word: 'secret-fragment', color: '#223344' }]
  const rows = [{ ...first, fingerprint: metadata }, extra]
  await loopback((req, res) => {
    requests.push(req.method + ' ' + req.url)
    if (req.headers.authorization !== 'Bearer fixture') {
      res.writeHead(401).end()
      return
    }
    res.end(JSON.stringify(req.url === '/themes/manifest' ? manifest(rows) :
      req.url === '/themes/bucket' ? { themes: rows } : { ok: true }))
  }, async (address, profile) => {
    const state = empty()
    const connection = new Accounts(profile, () => state.prefs, vi.fn(), vi.fn())
    await connection.run({ type: 'connect', target: 'sync', address, secret: 'fixture', remember: false })
    const sync = (action: 'downloadAll' | 'writeMerged') =>
      syncThemeLibrary({} as BrowserWindow, state, state.tracks, action, connection, vi.fn())
    await sync('downloadAll')
    expect(requests).toEqual(['GET /health'])
    vi.mocked(ask).mockResolvedValueOnce('confirm')
    await sync('downloadAll')
    expect(state.themes).toHaveLength(0)
    expect(requests.slice(1)).toEqual(['GET /themes/manifest', 'POST /themes/bucket'])
    state.tracks = { [track.id]: track }
    vi.mocked(ask).mockResolvedValueOnce('confirm').mockResolvedValueOnce('confirm')
    await sync('downloadAll')
    expect(state.themes).toHaveLength(1)
    expect(state.prefs.songThemes[track.id]).toBe(state.themes[0].id)
    vi.mocked(ask).mockResolvedValueOnce('confirm')
    expect(await sync('downloadAll')).toMatch(/暂无|No matching/)
    const filePath = join(profile, 'fixture.zip')
    vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({ canceled: false, filePath })
    vi.mocked(ask).mockResolvedValueOnce('confirm').mockResolvedValueOnce('confirm')
    await sync('writeMerged')
    const zip = readFolia(await readFile(filePath))
    expect(zip.themes).toContainEqual(first)
    expect(zip.themes).toContainEqual(second)
    expect(JSON.stringify(zip)).not.toContain('secret-fragment')
    expect(requests.slice(3)).toEqual(Array(3).fill('GET /themes/manifest'))
    const session = connection.themeSession()
    await connection.run({ type: 'disconnect', target: 'sync' })
    await expect(session.refresh()).rejects.toThrow()
  })
})

it('previews server restore, skips newer remote rows and resumes after a failed synthetic batch', async () => {
  const remote = [first]
  const sent: (typeof first)[][] = []
  const calls: string[] = []
  const data = Array.from({ length: 65 }, (_, i) => ({ ...second, fingerprint: 'netease:id:' + (101 + i) }))
  const changed = { ...first, updatedAt: '2025-04-01T00:00:00Z' }
  let race = 0
  await loopback(async (req, res) => {
    const path = req.url!
    calls.push(path)
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null
    if (path === '/themes/manifest') {
      if (race > 0 && --race === 0) remote[0] = changed
      res.end(JSON.stringify(manifest(remote)))
      return
    }
    if (path === '/themes/bucket') {
      const ids = body.bucketIds as number[]
      res.end(JSON.stringify({ themes: remote.filter(t => ids.some(i => bucketSummary([t])[i].count)) }))
      return
    }
    if (path === '/themes/put') {
      sent.push(body.themes)
      if (sent.length === 2) {
        res.end(JSON.stringify({ ok: false }))
        return
      }
      remote.push(...body.themes)
      res.end(JSON.stringify({ ok: true, savedCount: body.themes.length }))
      return
    }
    res.end(JSON.stringify({ ok: true }))
  }, async (address, profile) => {
    const state = empty()
    const connection = new Accounts(profile, () => state.prefs, vi.fn(), vi.fn())
    await connection.run({ type: 'connect', target: 'sync', address, secret: 'fixture', remember: false })
    const path = join(profile, 'import.json')
    const sample = structuredClone(data)
    sample[0].theme.dark.wordColors = [{ word: 'secret-fragment', color: '#ffffff' }]
    sample[0].theme.dark.lyricsIcons = ['Moon']
    await writeFile(path, JSON.stringify({
      kind: 'folia-sync-export', schemaVersion: 1,
      themes: [...sample, first, { ...second, fingerprint: 'file:///private' }, { invalid: true }, sample[1]]
    }))
    const restore = () => syncThemeLibrary({} as BrowserWindow, state, {}, 'restoreServer', connection, vi.fn())
    vi.mocked(dialog.showOpenDialog).mockResolvedValue({ canceled: false, filePaths: [path] })
    await restore()
    expect(calls).toEqual(['/health'])
    vi.mocked(ask).mockResolvedValueOnce('confirm').mockResolvedValueOnce('cancel')
    await restore()
    expect(sent).toHaveLength(0)
    const approve = () => vi.mocked(ask).mockResolvedValueOnce('confirm').mockResolvedValueOnce('confirm')
    race = 2
    approve()
    expect(await restore()).toMatch(/已变化|records changed/)
    expect(sent).toHaveLength(0)
    approve()
    expect(await restore()).toMatch(/64\/65/)
    expect(sent[0]).toEqual(data.slice(0, 64))
    expect(sent[1]).toEqual(data.slice(64))
    approve()
    expect(await restore()).toMatch(/ 1 /)
    expect(sent[2]).toEqual(data.slice(64))
    expect(remote).toEqual([changed, ...data])
    expect(JSON.stringify(sent)).not.toMatch(/private|secret-fragment|lyricsIcons/)
    expect(calls).not.toContain('/settings')
    expect(state.themes).toEqual([])
    vi.mocked(ask).mockResolvedValueOnce('confirm')
    expect(await restore()).toMatch(/最新|up to date/)
    expect(sent).toHaveLength(3)
    connection.stop()
  })
})
