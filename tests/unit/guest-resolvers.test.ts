import { afterEach, expect, it, vi } from 'vitest'
import { remoteTrack } from '../../src/services/media/remote'
import { javaLinks } from '../../src/services/integrations/javaResolvers'
import { musicdlLinks } from '../../src/services/integrations/musicdl'
import { decodeSongs, stream, qualityLabel } from '../../src/services/online'
import { openMedia, expectedDuration } from '../../src/services/media/responseStream'
import { NotAvailable } from '../../src/services/media/mediaPolicy'
import { flacPrefix } from '../helpers/media-header'
import { guideWave } from '../helpers/guide-wave.mjs'

const signal = new AbortController().signal
const mid = '000abcdef12345'
const qq = 'https://dl.stream.qqmusic.qq.com/F000source.flac'
const nc = 'https://m801.music.126.net/full.flac'
const track = (source = 'QQ') =>
  remoteTrack(source, source === 'QQ' ? mid : '42', '私有标题', '艺人', '', 175)[0]
const full = { mid, url: qq, interval: '02:55', quality: 'SQ无损音质', pay: '免费' }
const v2 = (input: string | URL) => new URL(input).pathname === '/v2/music/tencent'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('uses the JFJT form only on a content type mismatch and keeps both access decisions', async () => {
  const calls: RequestInit[] = []
  let status = 415
  let root = true
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    if (new URL(input).hostname !== 'dm.jfjt.cc') return Response.json({})
    calls.push(init)
    if (!(init.body instanceof URLSearchParams)) return new Response(null, { status })
    return Response.json({
      status: 200,
      canDownload: root,
      data: { id: 42, duration: 175000, url: nc, canDownload: true }
    })
  })
  const read = () => javaLinks(track('NC'), 999000, 'download', signal).next()
  expect((await read()).value).toBe(nc)
  expect(calls).toHaveLength(2)
  expect(String(calls[1].body)).toBe('url=42&level=lossless&type=json')
  expect(calls[1]).toMatchObject({ credentials: 'omit', redirect: 'error', method: 'POST' })
  root = false
  expect((await read()).done).toBe(true)
  status = 403
  calls.length = 0
  expect((await read()).done).toBe(true)
  expect(calls).toHaveLength(1)
})

it('never converts the matching JFJT ID, length or a play cache entry into a download grant', async () => {
  const t = track('NC')
  const opens: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const u = new URL(input)
    if (u.hostname === 'dm.jfjt.cc')
      return Response.json({ status: 200, data: { id: 42, duration: 175000, url: nc } })
    if (u.href === nc) {
      opens.push(u.hostname)
      return new Response(flacPrefix(), { headers: { 'content-type': 'audio/flac' } })
    }
    return Response.json({ code: -110, data: [{ id: 42, code: -110, url: null }] })
  })
  const play = await stream(t, null, signal, 999000, 'play', true, true)
  await play.body?.cancel()
  await expect(stream(t, null, signal, 999000, 'download', false, true)).rejects.toThrow(NotAvailable)
  expect(opens).toHaveLength(1)
})

it('recovers a guest QQ lossless request by MID after a missing address, without sharing keywords', async () => {
  const t = track()
  t.remote!.mediaMid = 'source'
  const calls: URL[] = []
  let refused = false
  vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
    const u = new URL(input)
    if (v2(u)) {
      calls.push(u)
      expect(init).toMatchObject({ credentials: 'omit', redirect: 'manual' })
      return Response.json({ code: 200, data: { ...full, canDownload: 1 } })
    }
    if (u.hostname === 'u.y.qq.com') {
      const item = { songmid: mid, purl: '', canDownload: 1, result: refused ? 104003 : 0 }
      return Response.json({ code: 0, req: { code: 0, data: { midurlinfo: [item] } } })
    }
    if (u.href === qq)
      return new Response(flacPrefix(175, 96000, 24), { headers: { 'content-type': 'audio/mpeg' } })
    return Response.json({ code: 110001 })
  })
  for (const purpose of ['play', 'download'] as const) {
    const r = await stream(t, null, signal, 999000, purpose, true, true)
    expect(qualityLabel(t, r)).toBe('FLAC · Hi-Res')
    if (purpose === 'download') expect(expectedDuration(r)).toBe(175)
    await r.body?.cancel()
  }
  await expect(stream(t, null, signal, 999000, 'play', false, false)).rejects.toThrow()
  refused = true
  await expect(stream(t, null, signal, 999000, 'play', false, true)).rejects.toThrow()
  expect(calls.map((u) => [...u.searchParams])).toEqual(
    Array(2).fill([
      ['mid', mid],
      ['quality', '10']
    ])
  )
})

it('rejects V2 mismatches, paid results, clips, encrypted files and ambiguous permission', async () => {
  let data: Record<string, unknown> = full
  let root: Record<string, unknown> = {}
  vi.stubGlobal('fetch', async (input: string) =>
    Response.json(v2(input) ? { code: 200, data, ...root } : {})
  )
  const read = (purpose: 'play' | 'download') =>
    musicdlLinks(track(), 'hires', purpose, signal, true).next()
  expect((await read('play')).value).toBe(qq)
  expect((await read('download')).done).toBe(true)
  for (const bad of [
    { mid: 'other' },
    { songmid: 'other' },
    { pay: '付费' },
    { pay: undefined },
    { quality: '音乐试听' },
    { interval: '00:30' },
    { interval: '02:80' },
    { trial: true },
    { url: 'https://dl.stream.qqmusic.qq.com/L400sample.m4a' },
    { url: 'https://dl.stream.qqmusic.qq.com/song.mflac' },
    { url: 'https://example.org/f.flac' }
  ]) {
    data = { ...full, canDownload: 1, ...bad }
    expect((await read('play')).done).toBe(true)
    expect((await read('download')).done).toBe(true)
  }
  data = { ...full, canDownload: 1 }
  root = { download: 0 }
  expect((await read('download')).done).toBe(true)
  root = { isTrial: true }
  expect((await read('play')).done).toBe(true)
})

it('checks the V3 wrapper and all aliases before consuming a link', async () => {
  for (const key of ['mid', 'songmid', 'song_mid', 'songMid']) {
    const data = [{ mid: 'other', url: qq }, { [key]: mid, url: qq }]
    vi.stubGlobal('fetch', async () => Response.json({ code: 0, data }))
    expect((await javaLinks(track(), 999000, 'play', signal).next()).value).toBe(qq)
  }
  for (const flags of [
    { isTrial: true },
    { needLogin: 1 },
    { songmid: 'other' },
    { song_mid: 'other' },
    { songMid: 'other' },
    { pay: '付费' },
    { quality: '音乐试听' },
    { duration: 30 },
    { canPlay: false }
  ]) {
    vi.stubGlobal('fetch', async () => Response.json({ code: 0, data: { mid, url: qq }, ...flags }))
    expect((await javaLinks(track(), 999000, 'play', signal).next()).done).toBe(true)
  }
})

it('cross-matches KG rendition hashes without merging conflicting editions or IDs', () => {
  const hash = 'a'.repeat(32),
    sq = 'b'.repeat(32),
    hr = 'c'.repeat(32)
  const row = { ID: '10', Duration: 175, SongName: 'A', SingerName: 'B', FileHash: hash }
  const donor = { ...row, ID: '11', SQFileHash: sq, ResFileHash: hr, ResFileSize: 4096 }
  const lookup = (...lists: object[]) => decodeSongs('KG', { data: { lists } })[0].remote!
  expect(lookup({ ...row, FileHash: sq.toUpperCase() }, donor)).toMatchObject({
    id: '10',
    hash: sq.toUpperCase(),
    hrHash: hr,
    qualityType: 0
  })
  expect(lookup({ ...row, hash_flac: sq, res_hash: hr })).toMatchObject({ sqHash: sq, hrHash: hr })
  for (const other of [{ Duration: 30 }, { ResFileSize: 0 }, { ResFileHash: '0'.repeat(32) }])
    expect(lookup(row, { ...donor, ...other }).hrHash).toBe('')
  expect(lookup(row, donor, { ...donor, ResFileHash: 'd'.repeat(32) }).hrHash).toBe('')
})

it('rejects a short but decodable audio notice returned as a full QQ file', async () => {
  const notice = guideWave(4)
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(notice, {
        headers: { 'content-type': 'audio/flac', 'content-length': String(notice.length) }
      })
  )
  for (const download of [true, false])
    await expect(
      openMedia(track(), null, signal, { url: qq, format: '', musicdl: true }, download)
    ).rejects.toThrow('incomplete')
})

it('checks the FLAC sample count for downloads as well as playback', async () => {
  vi.stubGlobal(
    'fetch',
    async () => new Response(flacPrefix(30), { headers: { 'content-type': 'audio/flac' } })
  )
  for (const download of [true, false])
    await expect(openMedia(track(), null, signal, { url: qq, format: '' }, download)).rejects.toThrow(
      NotAvailable
    )
})

it('looks up lossless KG renditions only on the platform and verifies the returned hash and length', async () => {
  const t = track('KG')
  const hash = 'A1'.repeat(16),
    sq = 'b2'.repeat(16),
    hr = 'C3'.repeat(16)
  Object.assign(t.remote!, { hash, sqHash: sq, hrHash: hr })
  const seen: string[] = []
  const url = 'https://cdn.kugou.com/test.flac'
  let overrides = {}
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    const id = u.searchParams.get('hash')!
    expect(u.hostname).toBe('trackercdn.kugou.com')
    expect(u.searchParams.get('behavior')).toBe('download')
    seen.push(id)
    return Response.json({ status: 1, priv_status: 1, hash: id, time_length: 175, url, ...overrides })
  })
  for (const [level, expected] of [
    [999000, sq],
    ['hires', hr]
  ] as const) {
    const report = {}
    const query = musicdlLinks(t, level, 'download', signal, false, false, report)
    expect((await query.next()).value).toBe(url)
    expect(report).toEqual({ fileChecksum: expected.toLowerCase() })
  }
  expect(seen).toEqual([sq, hr])
  for (overrides of [
    { hash },
    { hash: undefined },
    { time_length: 30 },
    { time_length: undefined },
    { isTrial: true },
    { status: 2 },
    { priv_status: 0 }
  ])
    expect((await musicdlLinks(t, 'hires', 'download', signal, true).next()).done).toBe(true)
})

it('does not send the next media request if a QQ mirror redirects to a clip or encrypted rendition', async () => {
  for (const name of ['L400short.m4a', 'secure.mflac', 'preview.mp3']) {
    const fetcher = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://dl.stream.qqmusic.qq.com/' + name }
        })
    )
    vi.stubGlobal('fetch', fetcher)
    await expect(openMedia(track(), null, signal, { url: qq, format: '' })).rejects.toThrow(NotAvailable)
    expect(fetcher).toHaveBeenCalledOnce()
  }
})

it('cancels V2 before opening a late URL and never sends non-song requests to it', async () => {
  const cancel = new AbortController()
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    calls.push(new URL(input).pathname)
    if (!v2(input)) return Response.json({})
    cancel.abort()
    return Response.json({ code: 200, data: full })
  })
  await expect(musicdlLinks(track(), 999000, 'play', cancel.signal, true).next()).rejects.toMatchObject({
    name: 'AbortError'
  })
  expect(calls).toEqual(['/v2/music/tencent'])
  calls.length = 0
  for (const meta of [{ songType: 1 }, { suggestion: true }, { id: '1234' }, { id: 'a&b' }]) {
    const t = track()
    Object.assign(t.remote!, meta)
    expect((await musicdlLinks(t, 999000, 'play', signal, true).next()).done).toBe(true)
  }
  expect(calls).not.toContain('/v2/music/tencent')
})

it('backs off on a V2 service error inside HTTP 200 without suspending V3', async () => {
  const now = Date.now()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now - 120000)
  let attempts = 0
  vi.stubGlobal('fetch', async (input: string) => {
    if (v2(input)) {
      attempts++
      return Response.json(attempts === 1 ? { code: 503 } : { code: 200, data: full })
    }
    return Response.json({ code: 0, data: full })
  })
  const read = () => musicdlLinks(track(), 999000, 'play', signal, true).next()
  expect((await read()).done).toBe(true)
  vi.advanceTimersByTime(59999)
  expect((await read()).done).toBe(true)
  expect(attempts).toBe(1)
  expect((await javaLinks(track(), 999000, 'play', signal).next()).value).toBe(qq)
  vi.advanceTimersByTime(1)
  expect((await read()).value).toBe(qq)
})
