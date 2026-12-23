import { vi, it, expect, afterEach } from 'vitest'
import { HomeServer } from '../../src/services/library/homeServer'
import { exportNotes, compareNotes } from '../../src/services/library/notesExchange'
import type { Local } from '../../src/shared/model'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
afterEach(() => vi.unstubAllGlobals())
it('does not forward credentials through redirects, arbitrary commands, unlisted items or foreign sessions', async () => {
  const a = 'a'.repeat(32),
    b = 'b'.repeat(32),
    user = 'c'.repeat(32),
    signal = new AbortController().signal
  for (const url of [
    'http://invalid.test',
    'https://user@host/',
    'https://host/?token=secret',
    'file:///abc'
  ])
    expect(() => new HomeServer(url, 'test-token')).toThrow()
  const home = new HomeServer('https://my.test/jellyfin', 'test-token')
  const fetcher = vi.fn(async (url: URL, options: RequestInit) => {
    expect(url.href.startsWith('https://my.test/jellyfin/')).toBe(true)
    expect(options.redirect).toBe('error')
    expect(url.href).not.toContain('test-token')
    expect(new Headers(options.headers).get('authorization')).toContain('test-token')
    if (url.pathname.endsWith('Users/Me')) return Response.json({ Id: user })
    if (url.pathname.endsWith('/Items') && url.searchParams.get('startIndex') === '40')
      return Response.json({
        Items: [{ Id: b, Type: 'Audio', CanDownload: false }, { Id: 'c'.repeat(32), Type: 'Audio' }],
        TotalRecordCount: 42
      })
    if (url.pathname.endsWith('/Items'))
      return Response.json({
        Items: [
          { Id: a, Name: 'Cloud', Type: 'Audio', CanDownload: true },
          { Id: b, Type: 'Audio', CanDownload: false }
        ],
        TotalRecordCount: 42
      })
    if (url.pathname.endsWith('/Sessions'))
      return Response.json([
        { Id: a, UserId: user, SupportsRemoteControl: true },
        { Id: b, UserId: b, SupportsRemoteControl: true }
      ])
    if (url.pathname.endsWith(a + '/Playing/PlayPause') && options.method === 'POST')
      return new Response(null, { status: 204 })
    if (url.pathname.endsWith(a + '/Download'))
      return new Response('example', { headers: { 'content-type': 'audio/mpeg' } })
    throw Error('Unexpected request')
  })
  vi.stubGlobal('fetch', fetcher)
  await home.login(signal)
  expect((await home.browse('', 0, signal)).more).toBe(true)
  const next = await home.browse('', 1, signal)
  expect(next.more).toBe(false)
  expect(next.items.map(({ id }) => id)).toEqual([a, b, 'c'.repeat(32)])
  expect(await home.devices(signal)).toHaveLength(1)
  await expect(home.control(b, 'Stop', signal)).rejects.toThrow()
  await home.control(a, 'PlayPause', signal)
  const dir = await mkdtemp(join(tmpdir(), 'lm-server-'))
  try {
    await expect(home.download(b, dir, signal)).rejects.toThrow()
    const { path } = await home.download(a, dir, signal)
    expect(await readFile(path, 'utf8')).toBe('example')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  expect(fetcher).toHaveBeenCalledTimes(7)
})
it('previews only unambiguous progress without copying paths, tags or access tokens', () => {
  const t = {
    id: '1',
    path: 'private.wav',
    title: 'hidden',
    artist: '',
    album: '',
    format: 'WAV',
    duration: 500,
    fingerprint: { sample: 'hint' },
    playbackNotes: { position: 8, marks: [{ time: 2, label: 'A' }] },
    remote: { token: 'SECRET' }
  } as Local
  const raw = exportNotes([t])
  expect(raw).not.toMatch(/private|hidden|hint|SECRET/)
  const other = { ...t, id: '2', playbackNotes: { position: 7, marks: [{ time: 3, label: 'B' }] } }
  const change = Array.from(compareNotes(raw, [other]).values())[0]
  expect(change.position).toBe(8)
  expect(change.marks.map((m) => m.label)).toEqual(['A', 'B'])
  expect(other.playbackNotes.position).toBe(7)
  const rounded = { ...other, playbackNotes: { position: 7.9999997, marks: [{ time: 2, label: 'A' }] } }
  expect(compareNotes(raw, [rounded]).size).toBe(0)
  rounded.playbackNotes.marks = []
  expect(Array.from(compareNotes(raw, [rounded]).values())[0].position).toBe(7.9999997)
  rounded.playbackNotes.position = 7.99
  expect(Array.from(compareNotes(raw, [rounded]).values())[0].position).toBe(8)
  expect(compareNotes(raw, [other, t]).size).toBe(0)
  expect(() => compareNotes(raw.replace('"position":8', '"position":-1'), [other])).toThrow()
})

it.each(['subsonic', 'openSubsonic'] as const)(
  'uses %s authentication and respects download roles',
  async (protocol) => {
    const signal = new AbortController().signal
    const salts = new Set<string>()
    const secret = 'test app key'
    let allowed = false
    const responder = vi.fn(async (url: URL, init: RequestInit) => {
      expect(init.redirect).toBe('error')
      expect(url.pathname.startsWith('/music/rest/')).toBe(true)
      const params = url.searchParams
      if (protocol === 'openSubsonic') {
        expect(params.get('apiKey')).toBe(secret)
        expect(['s', 'u', 't'].some((k) => params.has(k))).toBe(false)
      } else {
        expect(params.get('u')).toBe('小明')
        expect(params.has('apiKey')).toBe(false)
        expect(params.get('t')).toMatch(/^[a-f0-9]{32}$/)
        const salt = params.get('s')!
        expect(salts.has(salt)).toBe(false)
        salts.add(salt)
      }
      if (url.pathname.endsWith('/download.view')) {
        expect(params.get('id')).toBe('song/0')
        return new Response('ID3-data', { headers: { 'content-type': 'audio/mpeg' } })
      }
      const send = (body: object) => Response.json({ 'subsonic-response': { status: 'ok', ...body } })
      if (url.pathname.endsWith('/ping.view')) return send({})
      if (url.pathname.endsWith('/getUser.view'))
        return send({ user: { username: '小明', downloadRole: allowed } })
      expect(params.get('query')).toBe('River & sea')
      const start = Number(params.get('songOffset'))
      return send({
        searchResult3: {
          song: Array.from({ length: start ? 1 : 40 }, (_, i) => ({
            id: 'song/' + (start + i),
            title: 'Title',
            artist: 'Artist',
            album: 'Album'
          }))
        }
      })
    })
    vi.stubGlobal('fetch', responder)
    const dir = await mkdtemp(join(tmpdir(), 'lm-sonic-'))
    try {
      for (allowed of [false, true]) {
        const home = new HomeServer('https://library.test/music', secret, protocol, '小明')
        await home.login(signal)
        const first = await home.browse('River & sea', 0, signal)
        expect(first.items[0].download).toBe(allowed)
        expect(first.more).toBe(true)
        expect((await home.browse('River & sea', 1, signal)).items).toHaveLength(41)
        await expect(home.devices(signal)).rejects.toThrow()
        if (!allowed) await expect(home.download('song/0', dir, signal)).rejects.toThrow()
        else expect((await home.download('song/0', dir, signal)).entry.title).toBe('Title')
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
)

it('supports Emby user paths, numeric item IDs and server-wide download denial', async () => {
  const signal = new AbortController().signal
  const home = new HomeServer('https://library.test/emby', 'session-token', 'emby')
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    expect(new Headers(init.headers).get('X-Emby-Token')).toBe('session-token')
    expect(url.href).not.toContain('session-token')
    if (url.pathname === '/emby/Users/Me')
      return Response.json({ Id: 'a'.repeat(32), Policy: { EnableContentDownloading: false } })
    expect(url.pathname).toBe('/emby/Users/' + 'a'.repeat(32) + '/Items')
    return Response.json({
      Items: [{ Id: '14', Type: 'Audio', Name: 'Song', CanDownload: true }],
      TotalRecordCount: 1
    })
  })
  await home.login(signal)
  expect((await home.browse('', 0, signal)).items).toMatchObject([{ id: '14', download: false }])
  await expect(home.download('14', '', signal)).rejects.toThrow()
})
it('merges Plex music sections and only requests validated original part downloads', async () => {
  const signal = new AbortController().signal
  const home = new HomeServer('https://library.test/plex/', 'session-token', 'plex')
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    expect(new Headers(init.headers).get('X-Plex-Token')).toBe('session-token')
    expect(url.origin).toBe('https://library.test')
    const send = (v: object) => Response.json({ MediaContainer: v })
    if (url.pathname.endsWith('/sections'))
      return send({
        Directory: [
          { type: 'artist', key: '2' },
          { type: 'movie', key: '3' },
          { type: 'artist', key: '4' }
        ]
      })
    if (url.pathname.includes('/parts/')) {
      expect(url.pathname).toBe('/plex/library/parts/15/3000/file.flac')
      expect(url.search).toBe('?download=1')
      return new Response(null, { status: 403 })
    }
    expect(url.searchParams.get('type')).toBe('10')
    const key = url.pathname.endsWith('2/all') ? '2' : '4'
    expect(url.pathname).toBe('/plex/library/sections/' + key + '/all')
    const part = key === '2' ? '/library/parts/15/3000/file.flac' : 'https://elsewhere.test/file.mp3'
    return send({
      totalSize: 1,
      Metadata: [{ type: 'track', ratingKey: key, title: 'Song', Media: [{ Part: [{ key: part }] }] }]
    })
  })
  await home.login(signal)
  const page = await home.browse('', 0, signal)
  expect(page.items.map((i) => i.download)).toEqual([true, false])
  expect(JSON.stringify(page)).not.toMatch(/file.flac|elsewhere|session-token/)
  await expect(home.download('4', '', signal)).rejects.toThrow('Unavailable')
  await expect(home.download('2', '', signal)).rejects.toThrow('denied')
})

it('bounds WebDAV to direct children, hides paths and revokes stale directory actions', async () => {
  const home = new HomeServer('https://host.test/Music/', 'app pass', 'webdav', 'listener')
  const signal = new AbortController().signal
  const dir = await mkdtemp(join(tmpdir(), 'lm-dav-'))
  const row = (href: string, folder = false) =>
    '<d:response><d:href>' +
    href +
    '</d:href><d:propstat><d:prop><d:resourcetype>' +
    (folder ? '<d:collection/>' : '') +
    '</d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>'
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    expect(url.origin).toBe('https://host.test')
    expect(init.redirect).toBe('error')
    expect(new Headers(init.headers).get('authorization')).toMatch(/^Basic /)
    if (init.method === 'GET') {
      expect(url.pathname).toBe('/Music/Live/A%20B.mp3')
      return new Response('ID3-audio', { headers: { 'content-type': 'application/octet-stream' } })
    }
    expect(init.method).toBe('PROPFIND')
    expect(new Headers(init.headers).get('depth')).toBe('1')
    return new Response(
      '<d:multistatus xmlns:d="DAV:">' +
        (url.pathname === '/Music/'
          ? row('/Music/Live/', true) +
            row('https://others.test/other.mp3') +
            row('/Music/../other.mp3') +
            row('/Music/x%2fy.mp3') +
            row('/Music/%252e%252e%252fother.mp3') +
            row('/Music/other.mp3?x=1')
          : row('/Music/Live/A%20B.mp3')) +
        '</d:multistatus>',
      { status: 207 }
    )
  })
  try {
    await home.login(signal)
    const root = await home.browse('', 0, signal)
    expect(root.items).toEqual([])
    expect(root.folders).toHaveLength(1)
    const next = await home.folder(root.folders![0].id, signal)
    expect(next.items).toMatchObject([{ title: 'A B.mp3' }])
    expect(JSON.stringify(next)).not.toContain('/Music/')
    const id = next.items[0].id
    expect(await readFile((await home.download(id, dir, signal)).path, 'utf8')).toBe('ID3-audio')
    await home.folder('', signal)
    await expect(home.download(id, dir, signal)).rejects.toThrow()
    await expect(home.folder(root.folders![0].id, signal)).rejects.toThrow()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('checks the Emby user ID before browsing and keeps query input out of the route', async () => {
  const signal = new AbortController().signal
  expect(() => new HomeServer('https://library.test', 'user-token', 'emby', '../admin')).toThrow()
  const home = new HomeServer('https://library.test/emby/', 'user-token', 'emby', '125')
  vi.stubGlobal('fetch', async (url: URL) => {
    expect(url.pathname).toBe('/emby/Users/125')
    return Response.json({ Id: 126 })
  })
  await expect(home.login(signal)).rejects.toThrow('Wrong user')
})
it('negotiates older Subsonic only for version errors and never sends a plaintext password', async () => {
  const signal = new AbortController().signal
  const home = new HomeServer('https://library.test', 'sample-password', 'subsonic', 'me')
  const versions: string[] = []
  vi.stubGlobal('fetch', async (url: URL) => {
    expect(url.href).not.toContain('sample-password')
    expect(url.searchParams.has('p')).toBe(false)
    versions.push(url.searchParams.get('v')!)
    const data = versions.length === 1
      ? { status: 'failed', error: { code: 30 } }
      : { status: 'ok', searchResult3: {}, user: { username: 'me', downloadRole: false } }
    return Response.json({ 'subsonic-response': data })
  })
  await home.login(signal)
  expect((await home.browse('', 0, signal)).items).toEqual([])
  expect(versions).toEqual(['1.16.1', '1.13.0', '1.13.0', '1.13.0'])
})
