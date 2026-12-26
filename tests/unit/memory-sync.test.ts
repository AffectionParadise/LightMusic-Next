import { describe, it, expect, vi } from 'vitest'
import { zipSync } from 'fflate'
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { BrowserWindow } from 'electron'
import { Accounts } from '../../src/main/integrations/accounts'
import { ask } from '../../src/main/decision'
import { syncThemeLibrary } from '../../src/main/integrations/syncThemeLibrary'
import catalog from '../../src/shared/catalog.json'
import { empty, type Local } from '../../src/shared/model'
import { MemoryRecords } from '../../src/main/preferences/memoryRecords'
import {
  exportFolia,
  foliaFingerprint,
  foliaRecord,
  mappedThemes,
  paletteTheme,
  readFolia,
  foliaVisual
} from '../../src/main/integrations/foliaArchive'

vi.mock('electron', () => ({ dialog: {}, safeStorage: {} }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn(async () => 'cancel') }))

const track: Local = {
  id: '01',
  title: ' Piano  Sonata ',
  artist: 'Muse',
  format: 'FLAC',
  album: '',
  duration: 123
}
const song: Local = { ...track, id: 'NC-' + 'a'.repeat(64), source: 'NC', remote: { id: 777 } }
const sources = [
  { source: 'NC', active: true },
  { source: 'QQ', active: true }
]
describe('session cache ownership', () => {
  it('keeps pending lyrics from unrelated sources after selective cleanup', async () => {
    const cache = new MemoryRecords(new Map(), new Map())
    const request = (source: string) =>
      cache.lyric(
        { ...song, source },
        new AbortController().signal,
        async () => ({ lyric: 'test' }),
        () => true
      )
    const active = Promise.all([request('NC'), request('QQ')])
    cache.clear('source', 'NC')
    await active
    expect(cache.report(sources, 0).sources).toMatchObject([
      { source: 'NC', lyrics: 0 },
      { source: 'QQ', lyrics: 1 }
    ])
  })
  it('evicts only the selected source and keeps independent playlist and lyric counts', async () => {
    const browse = new Map([
      ['["NC","playlists"]', {}],
      ['["QQ","artist"]', {}]
    ])
    const details = new Map([['id', { value: { item: { source: 'QQ', kind: 'playlist' } } }]])
    const records = new MemoryRecords(browse, details)
    const load = vi.fn(async () => ({ lyric: '[00:00]Test' }))
    const request = () => records.lyric(song, new AbortController().signal, load, () => true)
    await request()
    await request()
    expect(load).toHaveBeenCalledTimes(1)
    expect(records.report(sources, 3)).toMatchObject({
      mix: 3,
      lyricCount: 1,
      playlists: 2,
      sources: [
        { source: 'NC', browse: 1, lyrics: 1 },
        { source: 'QQ', browse: 1, details: 1, lyrics: 0 }
      ]
    })
    expect(records.clear('source', 'NC')).toBe(2)
    expect(records.report(sources, 0)).toMatchObject({ lyricCount: 0, playlists: 1 })
    expect(records.clear('playlists')).toBe(1)
    expect([...browse.keys()]).toEqual(['["QQ","artist"]'])
    expect(details.size).toBe(0)
    await request()
    expect(load).toHaveBeenCalledTimes(2)
  })
  it('does not cache restricted, oversized, private or post-clear responses and expires after two minutes', async () => {
    const cache = new MemoryRecords(new Map(), new Map())
    const signal = new AbortController().signal
    const fetch = async () => ({ lyric: 'test' })
    await cache.lyric({ ...song, restricted: true }, signal, fetch, () => true)
    await cache.lyric(song, signal, fetch, () => false)
    await cache.lyric(
      song,
      signal,
      async () => ({ lyric: 'a'.repeat(262144) }),
      () => true
    )
    const active = cache.lyric(song, signal, fetch, () => true)
    cache.clear('lyrics')
    await active
    expect(cache.report(sources, 0).lyricCount).toBe(0)
    vi.useFakeTimers()
    try {
      await cache.lyric(song, signal, fetch, () => true)
      expect(cache.report(sources, 0).lyricCount).toBe(1)
      vi.advanceTimersByTime(120001)
      expect(cache.report(sources, 0).lyricCount).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
it('checks permissions before each local sync request, download, overwrite and disconnect', async () => {
  const requests: { path: string; method: string; body: unknown }[] = []
  const row = foliaRecord(foliaFingerprint(song)!, catalog.themes[0])
  row.theme = {
    light: { ...row.theme.light, name: 'Day', backgroundColor: '#ffffff', primaryColor: '#111111', secondaryColor: '#224477' },
    dark: { ...row.theme.dark, name: 'Night', backgroundColor: '#111111', primaryColor: '#ffffff', secondaryColor: '#ccddee' }
  }
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    requests.push({
      path: req.url!,
      method: req.method!,
      body: chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null
    })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(req.url === '/themes/get' ? { themes: [row] } : { ok: true }))
  })
  server.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw Error('loopback unavailable')
    const state = empty()
    state.current = 'first'
    state.queue = [{ key: state.current, id: song.id }]
    state.tracks = { [song.id]: song }
    const accounts = new Accounts('', () => state.prefs, vi.fn(), vi.fn())
    expect(() => accounts.themeSession()).toThrow()
    await accounts.run({
      type: 'connect',
      target: 'sync',
      remember: false,
      address: 'http://127.0.0.1:' + addr.port,
      secret: 'fixture'
    })
    const session = accounts.themeSession()
    const sync = (action: 'upload' | 'download') =>
      syncThemeLibrary({} as BrowserWindow, state, { [song.id]: song }, action, accounts, vi.fn())
    await sync('download')
    expect(requests).toHaveLength(1)
    vi.mocked(ask).mockResolvedValueOnce('confirm').mockResolvedValueOnce('confirm')
    await sync('download')
    expect(requests[1]).toEqual({
      method: 'POST',
      path: '/themes/get',
      body: { fingerprints: ['netease:id:777'] }
    })
    expect(state.prefs.songThemes[song.id]).toBe(state.themes[0].id)
    const pair = state.themes[0].folia!
    expect(pair.light.background).toBe('#ffffff')
    expect(pair.dark.background).toBe('#111111')
    pair.dark.wordColors = [{ word: 'private-fragment', color: '#ffffff' }]
    pair.dark.lyricsIcons = ['Moon']
    vi.mocked(ask).mockResolvedValueOnce('confirm').mockResolvedValueOnce('cancel')
    await sync('upload')
    expect(requests).toHaveLength(3)
    vi.mocked(ask).mockResolvedValueOnce('confirm').mockResolvedValueOnce('confirm')
    await sync('upload')
    expect(requests[4]).toMatchObject({
      method: 'POST',
      path: '/themes/put',
      body: { themes: [{ fingerprint: row.fingerprint, theme: {
        light: { name: 'Day', backgroundColor: '#ffffff' },
        dark: { name: 'Night', backgroundColor: '#111111' }
      } }] }
    })
    expect(JSON.stringify(requests[4].body)).not.toMatch(/private-fragment|lyricsIcons|wordColors/)
    await accounts.run({ type: 'disconnect', target: 'sync' })
    await expect(session.post('themes/get', {})).rejects.toThrow()
    expect(requests).toHaveLength(5)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

describe('Folia archive', () => {
  it('keeps the latest supported color record for duplicate fingerprints regardless of archive order', () => {
    const latest = foliaRecord(foliaFingerprint(track)!, catalog.themes[0])
    const previous = { ...latest, updatedAt: '2020-01-01T00:00:00Z' }
    for (const rows of [
      [latest, previous],
      [previous, latest]
    ]) {
      const matched = mappedThemes(rows, [track])
      expect(matched).toHaveLength(1)
      expect(matched[0].record.updatedAt).toBe(latest.updatedAt)
    }
  })
  it('round-trips only supported song colors through a bounded Folia ZIP', () => {
    const entry = foliaRecord(foliaFingerprint(track)!, catalog.themes[0])
    expect(entry.fingerprint).toBe('local|piano sonata|muse|125')
    expect(foliaFingerprint(song)).toBe('netease:id:777')
    expect(foliaFingerprint({ ...song, source: 'unsupported' })).toBeUndefined()
    const p = empty().prefs
    const mode = catalog.styles.find((s) => s.id !== 'normal')!.id
    const bytes = exportFolia({ ...p, style: mode }, [entry])
    const archive = readFolia(bytes)
    expect(foliaVisual(p, archive.settings).style).toBe(mode)
    const rows = mappedThemes(archive.themes, [track])
    expect(rows).toHaveLength(1)
    expect(paletteTheme(rows[0].record, true)).toMatchObject({
      image: '',
      mode: 'DARK',
      colors: { accent: catalog.themes[0].colors.accent }
    })
    expect(mappedThemes(archive.themes, [track, { ...track, id: 'another' }])).toEqual([])
  })
  it('rejects unexpected zip entries, oversized files, malformed colors and unsupported versions', () => {
    expect(() => readFolia(zipSync({ '../theme.json': Buffer.from('{}') }))).toThrow()
    expect(() => readFolia(Buffer.alloc(4194305))).toThrow()
    expect(() =>
      readFolia(
        Buffer.from(
          JSON.stringify({ kind: 'folia-sync-export', schemaVersion: 2, settings: null, themes: [] })
        )
      )
    ).toThrow()
    const entry = foliaRecord(foliaFingerprint(track)!, catalog.themes[0])
    entry.theme.light.accentColor = 'url(file:///unsafe)'
    expect(mappedThemes([entry], [track])).toEqual([])
  })
})
