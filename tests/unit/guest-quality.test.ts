import { afterEach, expect, it, vi } from 'vitest'
import { remoteTrack } from '../../src/services/media/remote'
import { resolveMedia } from '../../src/services/media/mediaSources'
import { link as ncLink } from '../../src/services/sources/nc/playback'
import { javaLinks } from '../../src/services/integrations/javaResolvers'
import { musicdlLinks } from '../../src/services/integrations/musicdl'
import { mediaIssue, stream, qualityLabel } from '../../src/services/online'
import { NotAvailable } from '../../src/services/media/mediaPolicy'
import { flacPrefix } from '../helpers/media-header'

const signal = new AbortController().signal
const mid = '00PublicSong'
const file = 'https://dl.stream.qqmusic.qq.com/F000abc.flac'
const mobile = 'https://i.y.qq.com/v8/playsong.html?songmid=' + mid + '&type=0'
const v3 = {
  mid,
  link: mobile,
  url: file,
  interval: '2分55秒',
  pay: '免费',
  type: 0,
  quality: 'SQ无损音质'
}
const song = (source: string) => remoteTrack(source, source === 'QQ' ? mid : '42', 'Test', 'A', '', 175)[0]
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it.each([0, 200])('checks V3 mobile links for success code %s', async (code) => {
  let data: Record<string, unknown> = v3
  vi.stubGlobal('fetch', async () => Response.json({ code, data }))
  const read = (purpose: 'play' | 'download') => javaLinks(song('QQ'), 999000, purpose, signal).next()
  expect((await read('play')).value).toBe(file)
  expect((await read('download')).done).toBe(true)
  data = { ...v3, canDownload: true }
  expect((await read('download')).value).toBe(file)
  for (const mismatch of [
    { songMID: 'another' },
    { link: mobile + '&songmid=other' },
    { link: mobile + '&type=113' },
    { link: mobile.replace('i.y.qq.com', 'example.org') },
    { type: 112 },
    { isTrial: 1 },
    { pay: '付费' }
  ]) {
    data = { ...v3, ...mismatch }
    expect((await read('play')).done).toBe(true)
  }
})

it('backs off only V3 for an HTTP 200 system failure and retains native playback', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.now() - 120000)
  let hits = 0
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const u = new URL(input)
    if (u.hostname === 'api.vkeys.cn')
      return Response.json(++hits === 1 ? { code: 2 } : { code: 0, data: v3 })
    if (u.hostname === 'u.y.qq.com')
      return Response.json({
        code: 0,
        req: {
          code: 0,
          data: {
            sip: ['https://dl.stream.qqmusic.qq.com/'],
            midurlinfo: [{ result: 0, songmid: mid, purl: 'F000abc.flac' }]
          }
        }
      })
    return new Response(flacPrefix(175), { headers: { 'content-type': 'audio/flac' } })
  })
  const t = song('QQ')
  t.remote!.mediaMid = 'abc'
  for (let i = 0; i < 2; i++) {
    const r = await stream(t, null, signal, 999000, 'play', false, true)
    expect(qualityLabel(t, r)).toContain('FLAC')
    await r.body?.cancel()
  }
  expect(hits).toBe(1)
  vi.advanceTimersByTime(60000)
  expect((await javaLinks(t, 999000, 'play', signal).next()).value).toBe(file)
  expect(hits).toBe(2)
  expect(mediaIssue(new NotAvailable('unavailable', 2), false)).toContain('服务暂时异常')
})

const low = 'https://a.music.126.net/full.mp3'
const sq = 'https://a.music.126.net/real.flac'
const info = { id: 42, code: 200, fee: 0, type: 'mp3', level: 'exhigh', url: low, br: 320000 }
const grant = { id: 42, fee: 0, st: 0, pl: 999000, dl: 999000, dlLevel: 'lossless', plLevel: 'lossless' }
const better = {
  ...info,
  level: 'lossless',
  type: 'flac',
  url: sq,
  size: 8000000,
  br: 999000,
  time: 175000
}

it.each(['lower', 'gateway'] as const)(
  'uses the web SQ request after an authorized NC %s response',
  async (mode) => {
    const paths: string[] = []
    let pl = 999000
    let blocked = false
    vi.stubGlobal('fetch', async (input: string) => {
      const { pathname } = new URL(input)
      paths.push(pathname)
      if (pathname.startsWith('/eapi/')) return Response.json({ code: 200, data: [info] })
      if (pathname.endsWith('v3/song/detail'))
        return Response.json({
          code: 200,
          privileges: [{ ...grant, pl }],
          songs: [{ id: 42, dt: 175000, sq: { size: better.size } }]
        })
      if (pathname.endsWith('player/url')) {
        if (blocked) return Response.json({ code: 200, data: [{ ...info, needLogin: true }] })
        return mode === 'gateway'
          ? new Response(null, { status: 503 })
          : Response.json({ code: 200, data: [info] })
      }
      return Response.json({ code: 200, data: [better] })
    })
    const read = async () =>
      (
        await ncLink({
          song: song('NC'),
          id: '42',
          requested: 999000,
          quality: 999000,
          enhanced: false,
          purpose: 'play',
          signal,
          backups: []
        })
      )?.url
    expect(await read()).toBe(sq)
    expect(paths.at(-1)).toBe('/weapi/song/enhance/player/url/v1')
    paths.length = 0
    blocked = true
    expect(await read()).toBe(low)
    expect(paths.at(-1)).toBe('/weapi/song/enhance/player/url')
    pl = 320000
    expect(await read()).toBe(low)
    expect(paths.at(-1)).toBe('/weapi/v3/song/detail')
  }
)

it.each(['play', 'download'] as const)(
  'requires an independent valid QQ %s grant for the same lossless file',
  async (purpose) => {
    const track = song('QQ')
    track.remote!.mediaMid = 'abc'
    const seen: string[] = []
    let old: Record<string, unknown> = {}
    let grant: Record<string, unknown> = {}
    let gateway = false
    let requiresLogin = ''
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const req = JSON.parse(String(init.body)).req
      seen.push(req.method)
      expect(req.param.filename).toEqual(['F000abc.flac'])
      if (gateway && req.method === 'CgiGetVkey') return new Response(null, { status: 503 })
      const item = {
        result: 0,
        songmid: mid,
        canDownload: 1,
        ...(req.method === 'CgiGetVkey' ? { purl: '', ...old } : { purl: 'F000abc.flac', ...grant })
      }
      return Response.json({
        code: 0,
        req: {
          code: 0,
          data: {
            sip: ['https://dl.stream.qqmusic.qq.com/'],
            needLogin: requiresLogin === req.method,
            midurlinfo: [item]
          }
        }
      })
    })
    const read = () => resolveMedia(track, signal, 999000, purpose)
    expect(await read()).toBe(file)
    expect(seen).toEqual(['CgiGetVkey', 'UrlGetVkey'])
    gateway = true
    expect(await read()).toBe(file)
    gateway = false
    for (requiresLogin of ['CgiGetVkey', 'UrlGetVkey']) {
      seen.length = 0
      await expect(read()).rejects.toBeInstanceOf(NotAvailable)
      expect(seen.at(-1)).toBe(requiresLogin)
    }
    requiresLogin = ''
    for (grant of [
      { songmid: 'other' },
      { filename: 'F000Other.flac' },
      { loginRequired: true },
      { result: 104003 },
      { is_trial: 1 },
      ...(purpose === 'download' ? [{ canDownload: false }] : [])
    ]) {
      await expect(read()).rejects.toBeInstanceOf(NotAvailable)
    }
    grant = {}
    for (old of [
      { result: 104003 },
      { result: 104013 },
      { needLogin: true },
      { is_trial: 1 },
      ...(purpose === 'download' ? [{ canDownload: 0 }] : [])
    ]) {
      seen.length = 0
      await expect(read()).rejects.toBeInstanceOf(NotAvailable)
      expect(seen).toEqual(['CgiGetVkey'])
    }
  }
)

it('isolates a non-JSON V3 outage and stops retries before exposing any media URL', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.now() - 30000)
  const fetcher = vi.fn(async () => new Response('<html>service unavailable</html>'))
  vi.stubGlobal('fetch', fetcher)
  for (let i = 0; i < 2; i++)
    expect((await javaLinks(song('QQ'), 999000, 'play', signal).next()).done).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(60000)
  await javaLinks(song('QQ'), 999000, 'play', signal).next()
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('does not suspend V3 after an HTTP gateway error on V2', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.now() + 120000)
  let count = 0
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    if (url.pathname === '/v2/music/tencent') {
      count++
      return new Response('', { status: 503 })
    }
    if (url.pathname === '/music/tencent/song/link') return Response.json({ code: 0, data: v3 })
    return Response.json({})
  })
  const t = song('QQ')
  t.remote!.id = '000abcdef12345'
  const read = () => musicdlLinks(t, 999000, 'play', signal, true).next()
  expect((await read()).done).toBe(true)
  expect((await read()).done).toBe(true)
  expect(count).toBe(1)
  expect((await javaLinks(song('QQ'), 999000, 'play', signal).next()).value).toBe(file)
})

it.each(['play', 'download'] as const)(
  'uses a separate NC %s grant only for a matching SQ release',
  async (purpose) => {
    const paths: string[] = []
    let access: Record<string, unknown> = grant
    let answer: Record<string, unknown> = better
    let code = 200
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const path = new URL(input).pathname
      paths.push(path)
      if (path.endsWith('player/url/v1')) return Response.json({ code: 200, data: [info] })
      if (path.endsWith('v3/song/detail'))
        return Response.json({
          code: 200,
          privileges: [access],
          songs: [{ id: 42, dt: 175000, sq: { size: 8000000 } }]
        })
      return Response.json({ code, data: purpose === 'download' ? answer : [answer] })
    })
    const read = async () =>
      (
        await ncLink({
          song: song('NC'),
          id: '42',
          requested: 999000,
          quality: 999000,
          enhanced: false,
          purpose,
          signal,
          backups: []
        })
      )?.url
    expect(await read()).toBe(sq)
    expect(paths.at(-1)).toMatch(purpose === 'download' ? /download\/url\/v1$/ : /player\/url$/)
    for (const bad of [
      { id: 43 },
      { size: 7700000 },
      { time: 'invalid' },
      { time: 30000 },
      { fee: 1 },
      { freeTrialInfo: { end: 30 } },
      { url: 'https://example.org/sample.flac' }
    ]) {
      answer = { ...better, ...bad }
      expect(await read()).toBe(low)
    }
    for (const patch of [
      { id: 43 },
      { fee: 1 },
      { pl: 320000, dl: 320000 },
      { dlLevel: 'exhigh', plLevel: 'exhigh' }
    ]) {
      access = { ...grant, ...patch }
      paths.length = 0
      expect(await read()).toBe(low)
      expect(paths).toHaveLength(2)
    }
    if (purpose === 'download') {
      access = { ...grant, pl: 320000, plLevel: 'exhigh' }
      code = 301
      await expect(read()).rejects.toMatchObject({ detail: 'audio-download' })
      access = { ...grant, dl: 0 }
      await expect(read()).rejects.toMatchObject({ detail: 'audio-download' })
    }
  }
)

it.each(['play', 'download'] as const)(
  'rechecks KG %s quality with the precise permitted rendition hash',
  async (purpose) => {
    const t = song('KG')
    const hash = 'a'.repeat(32),
      sqHash = 'b'.repeat(32)
    const released = {
      album_audio_id: 42,
      album_id: 7,
      hash,
      _errno: 0,
      is_publish: 1,
      status: 1,
      pay_type: 0,
      fail_process: 0,
      privilege: 0
    }
    const same = {
      ...released,
      hash: sqHash,
      quality: 'flac',
      level: 5,
      info: { extname: 'flac', duration: 175000, filesize: 12000000 }
    }
    Object.assign(t.remote!, { hash, kgMixId: '42', releaseId: '7' })
    const lower = 'https://cdn.kugou.com/first.mp3',
      higher = 'https://cdn.kugou.com/second.flac'
    let original = {}
    let related: object[] = [same],
      correction = {}
    const calls: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
      const u = new URL(input)
      if (u.pathname.endsWith('/lite')) {
        calls.push(JSON.parse(String(init.body)).behavior)
        return Response.json({ status: 1, data: [{ ...released, relate_goods: related }] })
      }
      const target = u.searchParams.get('hash')
      calls.push(target + ':' + u.searchParams.get('behavior'))
      return Response.json({
        status: 1,
        priv_status: 1,
        timeLength: 175,
        hash: target,
        ...(target === hash
          ? { url: [lower], extName: 'mp3', ...original }
          : { url: [higher], extName: 'flac', ...correction })
      })
    })
    const read = () => resolveMedia(t, signal, 999000, purpose)
    expect(await read()).toBe(higher)
    expect(calls).toEqual([hash + ':' + purpose, purpose, sqHash + ':' + purpose])
    t.remote!.hqHash = 'e'.repeat(32)
    for (original of [{ url: [], fail_process: [] }, { hash: t.remote!.hqHash }])
      expect(await read()).toBe(higher)
    original = { fail_process: ['pkg'] }
    calls.length = 0
    expect(await read()).toBe(lower)
    expect(calls).toHaveLength(1)
    original = {}
    for (const bad of [
      { privilege: 10 },
      { pay_type: 3 },
      { album_id: 8 },
      { album_audio_id: 99 },
      { status: 0 },
      { fail_process: 12 },
      { level: 4 },
      { isTrial: true }
    ]) {
      related = [{ ...same, ...bad }]
      calls.length = 0
      expect(await read()).toBe(lower)
      expect(calls).toHaveLength(2)
    }
    related = [same, { ...same, hash: 'c'.repeat(32) }]
    expect(await read()).toBe(lower)
    related = [same]
    for (correction of [
      { hash },
      { priv_status: 0 },
      { timeLength: 30 },
      { fileSize: 12000001 },
      { loginRequired: true },
      { fail_process: ['buy'] },
      { isTrial: 1 },
      { extName: 'mflac' }
    ])
      expect(await read()).toBe(lower)
  }
)
