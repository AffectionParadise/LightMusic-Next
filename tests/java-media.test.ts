import { createCipheriv } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { audioLevels } from '../src/shared/quality'
import { defaults } from '../src/shared/model'
import { remoteTrack } from '../src/services/remote'
import { javaLinks } from '../src/services/javaResolvers'
import { kgTracker, qqFile } from '../src/services/mediaRequests'
import { discover } from '../src/services/discover'
import { directVideoHost, NotAvailable, resolveMedia } from '../src/services/mediaSources'
import { deliveredSource, stream, search } from '../src/services/online'

const signal = new AbortController().signal
const hash = 'e'.repeat(32)
const track = (source: string, id: string, video = false) =>
  remoteTrack(source, id, 'Title', 'Artist', '', 0, video)[0]
const file = (video = false) =>
  new Response(video ? '0000ftypisom0000' : 'ID3-test-fixture', {
    headers: { 'content-type': video ? 'video/mp4' : 'audio/mpeg' }
  })
afterEach(() => vi.unstubAllGlobals())

it('enables Java resolvers by default and separates seeks, downloads and native playback', async () => {
  expect(defaults.javaResolvers).toBe(true)
  const song = track('NC', '42')
  song.remote!.canDownload = 1
  const calls: string[] = []
  const bodies: unknown[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    calls.push(url.hostname)
    if (url.pathname === '/Song_V1') {
      bodies.push([JSON.parse(String(init.body)), init.credentials, init.redirect])
      const data = { id: 42, url: 'https://a.music.126.net/public.mp3' }
      return Response.json({
        status: 200,
        data:
          url.hostname === 'dm.jfjt.cc'
            ? [data]
            : { ...data, url: 'https://a.music.126.net.invalid/bad.mp3' }
      })
    }
    if (url.pathname === '/eapi/song/enhance/player/url/v1')
      return Response.json({
        code: 200,
        data: [
          { id: 42, code: 200, url: 'https://b.music.126.net/native.mp3', type: 'mp3', freeTrialInfo: null }
        ]
      })
    return file()
  })
  for (const purpose of ['play', 'play', 'download'] as const)
    await stream(song, null, signal, 128000, purpose, true, defaults.javaResolvers)
  await stream(song, null, signal, 128000, 'play', true, false)
  const attempt = ['ncm.kangqiovo.com', 'dm.jfjt.cc', 'a.music.126.net']
  expect(calls).toEqual([
    ...attempt,
    'a.music.126.net',
    ...attempt,
    'interface.music.163.com',
    'b.music.126.net'
  ])
  expect(bodies).toEqual(Array(4).fill([{ url: '42', level: 'standard', type: 'json' }, 'omit', 'error']))
})

it('never shares recording IDs for downloads without unambiguous permission', async () => {
  const f = vi.fn()
  vi.stubGlobal('fetch', f)
  for (const data of [
    {},
    { download: 0 },
    { canDownload: '1', allowDownload: false },
    { canDownload: 1, isDownload: '0' },
    { canDownload: 'unknown' }
  ]) {
    const t = track('NC', '42')
    Object.assign(t.remote!, data)
    expect((await javaLinks(t, 128000, 'download', signal).next()).done).toBe(true)
  }
  expect(f).not.toHaveBeenCalled()
})
it('does not send paid, preview, video, suggestion or download-restricted items to external services', async () => {
  const f = vi.fn()
  vi.stubGlobal('fetch', f)
  for (const flags of [
    { fee: 1 },
    { freeTrialInfo: {} },
    { suggestion: true },
    { payDown: 1 },
    { privilege: 1 },
    { is_trial: 1 }
  ]) {
    const song = track('NC', '18')
    Object.assign(song.remote!, flags)
    expect((await javaLinks(song, 128000, 'download', signal).next()).done).toBe(true)
  }
  expect((await javaLinks(track('QQ', 'vid', true), 128000, 'play', signal).next()).done).toBe(true)
  expect(f).not.toHaveBeenCalled()
})

it('authenticates the Znnu reply after invalid Song_V1 responses', async () => {
  const key = Buffer.alloc(32, 8),
    iv = Buffer.alloc(12, 3)
  const url = 'https://a.music.126.net/42.flac'
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify({ url, id: 42 })),
    cipher.final()
  ]).toString('base64')
  const tag = cipher.getAuthTag()
  let submitted: unknown
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const u = new URL(input)
    if (u.pathname === '/Song_V1')
      return Response.json({
        status: 200,
        data: u.hostname === 'dm.jfjt.cc' ? [{ url, freeTrialInfo: {} }] : { url, id: 88 }
      })
    if (u.pathname === '/api/key')
      return Response.json({ code: 200, data: { key: key.toString('base64'), keyToken: 'test-token' } })
    const p = new URLSearchParams(String(init.body))
    submitted = [
      new Headers(init.headers).get('X-Key-Token'),
      p.get('id'),
      p.get('level'),
      p.get('signature')
    ]
    return Response.json({
      code: 200,
      data: { iv: iv.toString('base64'), tag: tag.toString('base64'), ciphertext }
    })
  })
  const open = () => javaLinks(track('NC', '42'), 'master', 'play', signal).next()
  expect((await open()).value).toBe(url)
  expect(submitted).toEqual(['test-token', '42', 'jymaster', expect.stringMatching(/^[a-f0-9]{64}$/)])
  tag[0] ^= 1
  expect((await open()).done).toBe(true)
})

it('uses KG hashes and QQ song MIDs with the requested rendition and validates returned hosts', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    calls.push(input)
    return input.includes('chksz.com')
      ? Response.json({ code: 200, url: 'https://cdn.kugou.com/test.flac', hash })
      : Response.json({ code: 0, data: { mid: 'a21', url: 'https://dl.stream.qqmusic.qq.com/test.flac' } })
  })
  expect((await javaLinks(track('KG', hash), 999000, 'play', signal).next()).value).toContain(
    'cdn.kugou.com'
  )
  expect((await javaLinks(track('QQ', 'a21'), 'hires', 'play', signal).next()).value).toContain(
    'qqmusic.qq.com'
  )
  expect(calls).toEqual([
    'https://api.chksz.com/api/kugou_music?id=' + hash + '&size=flac',
    'https://api.vkeys.cn/music/tencent/song/link?mid=a21&quality=11'
  ])
})

it('maps all seven Java quality levels for QQ filenames and the KG tracker', async () => {
  const calls: unknown[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const u = new URL(input)
    calls.push([
      u.origin + u.pathname,
      new Headers(init.headers).get('x-router'),
      u.searchParams.get('hash'),
      u.searchParams.get('quality'),
      u.searchParams.get('key')
    ])
    return Response.json({ status: 1 })
  })
  for (const level of audioLevels) await kgTracker(hash, level, signal)
  expect(calls).toEqual(
    ['128', '320', '320', 'flac', 'high', 'viper_atmos', 'viper_clear'].map((q) => [
      'https://gateway.kugou.com/v5/url',
      'trackercdn.kugou.com',
      hash,
      q,
      expect.stringMatching(/^[a-f0-9]{32}$/)
    ])
  )
  expect(audioLevels.map((q) => qqFile('mid', q))).toEqual([
    'M500mid.mp3',
    'M800mid.mp3',
    'M800mid.mp3',
    'F000mid.flac',
    'RS01mid.flac',
    'Q000mid.flac',
    'AI00mid.flac'
  ])
})

it('tries a verified same-quality KG MV mirror on certificate mismatch without downgrading TLS', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    calls.push(url.origin)
    if (url.hostname === 'm.kugou.com')
      return Response.json({
        mvdata: {
          sq: {
            downurl: 'http://first.kugou.com/720.mp4',
            backupdownurl: ['https://untrusted.invalid/file', 'http://second.kugou.com/720.mp4']
          }
        }
      })
    if (url.hostname === 'first.kugou.com')
      throw new TypeError('fetch failed', { cause: { code: 'ERR_TLS_CERT_ALTNAME_INVALID' } })
    return file(true)
  })
  await stream(track('KG', hash, true), null, signal, 720)
  expect(calls).toEqual(['https://m.kugou.com', 'https://first.kugou.com', 'https://second.kugou.com'])
})

it('converts a NetEase Mlog before requesting its video and rejects preview URLs', async () => {
  const song = track('NC', '100', true)
  Object.assign(song.remote!, { mlogId: 'M123' })
  const paths: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const path = new URL(input).pathname
    paths.push(path)
    if (path.endsWith('/convert/id')) return Response.json({ code: 200, data: 'V123' })
    return Response.json({
      code: 200,
      urls: [{ id: 'V123', url: 'https://cdn.vod.126.net/video.mp4', freeTrialInfo: {} }]
    })
  })
  await expect(stream(song, null, signal, 720)).rejects.toBeInstanceOf(NotAvailable)
  expect(paths).toEqual(['/weapi/mlog/video/convert/id', '/weapi/cloudvideo/playurl'])
})

it('keeps 5sing type and artist IDs on the selected page and omits credentials', async () => {
  const f = vi.fn().mockResolvedValue(
    Response.json({
      list: [{ songId: 56, typeEname: 'fc', songName: '例', singer: '歌手', singerId: 82 }],
      pageInfo: { cur: 2, totalPages: 4 }
    })
  )
  vi.stubGlobal('fetch', f)
  const rows = await search('例', 'FS', 2, signal)
  expect(rows[0].remote).toMatchObject({ id: 'fc_56', credits: [{ id: 82, name: '歌手' }] })
  const [input, init] = f.mock.calls[0]
  expect(new URL(input).searchParams.get('page')).toBe('2')
  expect(init).toMatchObject({ redirect: 'error', credentials: 'omit' })
})

it('checks Bilibili rights before looking up a missing CID', async () => {
  const f = vi
    .fn()
    .mockResolvedValue(Response.json({ code: 0, data: { bvid: 'BVxyz', rights: { pay: 1 } } }))
  vi.stubGlobal('fetch', f)
  await expect(resolveMedia(track('BI', 'BVxyz', true), signal, 720, 'play')).rejects.toBeInstanceOf(
    NotAvailable
  )
  expect(f).toHaveBeenCalledTimes(1)
})

it('restricts direct video requests to exact hosts, omits credentials and rejects redirects', async () => {
  const path = '/123/456/KGTX/CLTX002/signed.mp4'
  const raw = 'http://fsmvpc.tx.kugou.com' + path
  for (const url of [
    'http://fsmvpc.tx.kugou.com.invalid' + path,
    'http://user@fsmvpc.kugou.com' + path,
    'http://fsmvpc.kugou.com:8080' + path,
    'http://fsmvpc.kugou.com/index.html',
    'http://ykj-eos-wx2-01.eos-wuxi-3.cmecloud.cn/file'
  ])
    expect(directVideoHost('KG', new URL(url))).toBe(false)
  expect(directVideoHost('LZ', new URL('https://ykj-eos-wx2-01.eos-wuxi-3.cmecloud.cn/clip'))).toBe(true)
  expect(directVideoHost('LZ', new URL('https://other.eos-wuxi-3.cmecloud.cn/clip'))).toBe(false)
  const f = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ mvdata: { sq: { downurl: raw } } }))
    .mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: 'https://example.invalid' } })
    )
  vi.stubGlobal('fetch', f)
  await expect(stream(track('KG', hash, true), null, signal, 720)).rejects.toBeInstanceOf(NotAvailable)
  expect(f).toHaveBeenCalledTimes(2)
  expect(String(f.mock.calls[1][0])).toBe(raw)
  expect(f.mock.calls[1][1]).toMatchObject({ redirect: 'error', credentials: 'omit' })
})

it('keeps Java user and playlist metadata and stops Bilibili at the provider page count', async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        list: [{ id: 7, nickName: '<b>A</b>', sex: 0, fans: 20, follow: 8, totalSong: 40 }],
        pageInfo: { cur: 1, totalPages: 1 }
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        list: [{ songListId: 12, userId: 7, title: '歌单', songCnt: 32 }],
        pageInfo: { cur: 1, totalPages: 1 }
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        data: {
          wbi_img: {
            img_url: 'https://i.example/' + hash + '.png',
            sub_url: 'https://i.example/' + hash + '.png'
          }
        }
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        code: 0,
        data: {
          numResults: 21,
          numPages: 2,
          result: [{ mid: 9, uname: '作者', gender: 2, fans: 51, videos: 9 }]
        }
      })
    )
  vi.stubGlobal('fetch', f)
  expect(await discover('user', 'A', 1, signal, 'FS')).toMatchObject({
    items: [{ name: 'A', userStats: { gender: 'male', fans: 20, following: 8, works: 40 } }],
    more: false
  })
  expect(await discover('playlist', 'A', 1, signal, 'FS')).toMatchObject({
    items: [{ id: '7_12', creatorId: '7', trackCount: 32 }]
  })
  expect(await discover('user', 'A', 2, signal, 'BI')).toMatchObject({
    items: [{ id: '9', userStats: { gender: 'female', fans: 51, works: 9 } }],
    more: false,
    total: 21
  })
  const url = new URL(f.mock.calls[3][0])
  expect(url.pathname).toBe('/x/web-interface/search/type')
  expect(url.searchParams.get('search_type')).toBe('bili_user')
  expect(url.searchParams.get('page')).toBe('2')
  expect(url.searchParams.get('w_rid')).toMatch(/^[a-f0-9]{32}$/)
})

it('uses the embedded NetEase identifier and records the actual source without sharing the forum ID', async () => {
  const t = track('HF', '402')
  const f = vi
    .fn()
    .mockResolvedValueOnce(
      new Response('<div class="abc-splayer-player" data-type="netease" data-href="991"></div>')
    )
    .mockResolvedValueOnce(
      Response.json({ status: 200, data: { id: 991, url: 'https://a.music.126.net/plain.mp3' } })
    )
    .mockResolvedValueOnce(file())
  vi.stubGlobal('fetch', f)
  const reply = await stream(t, null, signal, 128000, 'play', true, true)
  expect(JSON.parse(f.mock.calls[1][1].body).url).toBe('991')
  expect(deliveredSource(t, reply)).toBe('NC')
})

it('recognizes a Java-imported NetEase Mlog with only type and id', async () => {
  const t = track('NC', 'mlog244', true)
  Object.assign(t.remote!, { type: 2 })
  const f = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ code: 200, data: 'V244' }))
    .mockResolvedValueOnce(
      Response.json({ code: 200, urls: [{ url: 'https://cdn.vod.126.net/video.mp4' }] })
    )
    .mockResolvedValueOnce(file(true))
  vi.stubGlobal('fetch', f)
  await stream(t, null, signal, 720)
  expect(new URL(f.mock.calls[0][0]).pathname).toBe('/weapi/mlog/video/convert/id')
  expect(new URL(f.mock.calls[1][0]).pathname).toBe('/weapi/cloudvideo/playurl')
})

it('uses the Java QQ MV quality and last freeflow URL, with a video-only HTTPS CDN', async () => {
  const id = '012sample'
  const t = track('QQ', id, true)
  const host = 'v0.stream.tencentmusic.com'
  const clip = {
    mp4: [
      { filetype: 20, freeflow_url: ['https://a.video.qq.com/sd.mp4'] },
      {
        filetype: 30,
        freeflow_url: ['https://a.video.qq.com/backup.mp4', 'http://' + host + '/hd.mp4?sign=example']
      },
      { filetype: 40, freeflow_url: ['https://a.video.qq.com/fhd.mp4'] }
    ]
  }
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const u = new URL(input)
    if (u.hostname === 'u.y.qq.com') {
      expect(JSON.parse(String(init.body)).getMvUrl).toEqual({
        module: 'gosrf.Stream.MvUrlProxy',
        method: 'GetMvUrls',
        param: { vids: [id], request_typet: 10001 }
      })
      return Response.json({ code: 0, getMvUrl: { code: 0, data: { [id]: clip } } })
    }
    calls.push(u.href)
    expect(init.redirect).toBe('error')
    return file(true)
  })
  for (const use of ['play', 'download'] as const) await stream(t, null, signal, 720, use, false, true)
  expect(calls).toEqual(Array(2).fill('https://' + host + '/hd.mp4?sign=example'))
  for (const candidate of [
    'http://' + host + '/hd.mp4',
    'https://' + host + '.example.org/clip.mp4',
    'https://' + host + '/stream.m3u8',
    'https://user@' + host + '/hd.mp4'
  ])
    expect(directVideoHost('QQ', new URL(candidate))).toBe(false)
  clip.mp4 = []
  await expect(resolveMedia(t, signal, 720, 'play')).rejects.toBeInstanceOf(NotAvailable)
})

it('does not let a KG web fallback throttle hide a working Java tracker in the same queue', async () => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now() - 120000)
  const f = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ status: 0 }))
    .mockResolvedValueOnce(Response.json({ status: 0, errcode: 1002 }))
    .mockResolvedValueOnce(Response.json({ status: 0 }))
    .mockResolvedValueOnce(
      Response.json({ status: 1, priv_status: 1, url: ['https://cdn.kugou.com/next.mp3'] })
    )
  vi.stubGlobal('fetch', f)
  try {
    await expect(resolveMedia(track('KG', hash), signal, 128000, 'play')).rejects.toThrow('HTTP 429')
    await expect(resolveMedia(track('KG', hash), signal, 128000, 'download')).rejects.toThrow('HTTP 429')
    await expect(resolveMedia(track('KG', 'a'.repeat(32)), signal, 128000, 'play')).resolves.toBe(
      'https://cdn.kugou.com/next.mp3'
    )
    expect(f.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/v5/url',
      '/app/i/getSongInfo.php',
      '/v5/url',
      '/v5/url'
    ])
  } finally {
    time.mockRestore()
  }
})
