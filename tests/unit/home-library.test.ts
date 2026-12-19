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
