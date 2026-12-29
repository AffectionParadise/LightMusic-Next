import { afterEach, expect, it, vi } from 'vitest'
import { stream, alternativeBatches } from '../../src/services/online'
import { requireSource } from '../../src/services/sources/registry'
import { NotAvailable } from '../../src/services/media/mediaPolicy'
import { remoteTrack } from '../../src/services/media/remote'

import { resolveMedia } from '../../src/services/media/mediaSources'
import { video as biliVideo } from '../../src/services/sources/bi/common'
import { dash } from '../../src/services/sources/bi/playback'
import { renditionChecksums } from '../../src/services/media/mediaResponse'
const signal = new AbortController().signal

it('matches beyond the visible Qishui page without changing pagination or requesting more pages', async () => {
  const api = requireSource('QS')
  const list = Array.from({ length: 205 }, (_, i) => ({
    title: i === 109 ? 'Wanted' : 'Other ' + i,
    item_id: String(1000 + i),
    author_info: { name: 'Artist' },
    duration: 64
  }))
  let requests = 0
  vi.stubGlobal('fetch', async (url: string) => {
    const u = new URL(url)
    if (u.hostname === 'api.qishui.com') return new Response('')
    expect(u.hostname).toBe('api-vehicle.volcengine.com')
    requests++
    return Response.json({ data: { list } })
  })
  const first = await api.search('Wanted', 1, signal)
  const second = await api.search('Wanted', 2, signal)
  expect(first).toHaveLength(30)
  expect(first.some((t) => t.title === 'Wanted')).toBe(false)
  expect(second[0].title).toBe('Other 30')
  expect(requests).toBe(1)
  const all = await api.searchCandidates!('Wanted', signal)
  expect(requests).toBe(2) // 一组稳定分页数据，另加一次新的匹配查询。
  expect(all).toHaveLength(200)
  expect(all[109].title).toBe('Wanted')
})

it.each(['title', 'artist', 'wrong album', 'different edit', 'restricted', 'cancel'])(
  'tries release metadata after ordinary Qianqian switch candidates fail (%s)',
  async (mode) => {
    const ref = remoteTrack('QI', 'T42', 'Missing', 'Artist', 'Release', 64)[0]
    const alt = remoteTrack('QS', '991', 'Missing', 'Artist', '', mode === 'different edit' ? 69 : 64)[0]
    if (mode === 'restricted') alt.noDownload = true
    const ctl = new AbortController()
    vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }))
    const api = requireSource('QS')
    const terms: string[] = []
    const visible = vi.spyOn(api, 'search').mockImplementation(async (text) => {
      terms.push(text)
      return []
    })
    const query = vi.spyOn(api, 'searchCandidates').mockImplementation(async (text) => {
      terms.push(text)
      if (!text.endsWith(' Release')) return []
      if (mode === 'cancel') ctl.abort()
      if (mode === 'artist' && text === 'Missing Release') return []
      return [alt]
    })
    const fill = vi.spyOn(api, 'enrich').mockImplementation(async (items) => {
      items.forEach((t) => {
        t.album = mode === 'wrong album' ? 'Other' : 'Release'
      })
    })
    try {
      const results = alternativeBatches(ref, ctl.signal, 'download')
      if (mode === 'cancel') await expect(results.next()).rejects.toMatchObject({ name: 'AbortError' })
      else {
        const hits = []
        for await (const row of results) hits.push(...row)
        expect(hits.map((t) => t.id)).toEqual(mode === 'title' || mode === 'artist' ? [alt.id] : [])
      }
      expect(terms).toContain('Missing Artist')
      expect(terms.indexOf('Missing Release')).toBeGreaterThan(terms.indexOf('Missing Artist'))
      if (mode === 'artist') expect(terms).toContain('Artist Release')
      if (mode === 'restricted') expect(fill).not.toHaveBeenCalled()
    } finally {
      visible.mockRestore()
      query.mockRestore()
      fill.mockRestore()
    }
  }
)

it.each(['authorized', 'missing', 'denied', 'paid', 'cid', 'bvid', 'explicit', 'details'])(
  'requires a fresh matching grant for a popular video with a placeholder flag (%s)',
  async (mode) => {
    const entry = {
      bvid: 'BVdemo',
      cid: 44,
      title: 'Video',
      duration: 60,
      rights: { download: 0 },
      ...(mode === 'explicit' ? { canDownload: false } : {})
    }
    const track = biliVideo(entry, undefined, mode !== 'details')[0]
    const fetch = vi.fn(async (input: string) => {
      const path = new URL(input).pathname
      if (path.endsWith('/view'))
        return Response.json({
          code: 0,
          data: {
            bvid: mode === 'bvid' ? 'BVother' : 'BVdemo',
            cid: mode === 'cid' ? 55 : 44,
            rights: {
              download: mode === 'missing' ? undefined : mode === 'denied' ? 0 : 1,
              pay: mode === 'paid' ? 1 : 0
            }
          }
        })
      if (path.endsWith('/nav'))
        return Response.json({
          data: {
            wbi_img: {
              img_url: 'https://i0.hdslb.com/' + 'a'.repeat(32) + '.png',
              sub_url: 'https://i0.hdslb.com/' + 'b'.repeat(32) + '.png'
            }
          }
        })
      return Response.json({ code: 0, data: { cid: 44, bvid: 'BVdemo' } })
    })
    vi.stubGlobal('fetch', fetch)
    const check = dash(track, 480, 'download', signal)
    if (mode === 'authorized') await expect(check).resolves.toBeUndefined()
    else await expect(check).rejects.toThrow()
    const requests = fetch.mock.calls.map(([url]) => new URL(url).pathname)
    if (mode === 'authorized') expect(requests.at(-1)).toMatch(/playurl$/)
    else if (mode === 'explicit' || mode === 'details') expect(requests).toEqual([])
    else expect(requests).toEqual(['/x/web-interface/view'])
  }
)
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it.each([
  'resume',
  'other job',
  'expired',
  'missing',
  'denied',
  'other tier',
  'other id',
  'other tag',
  'changed'
])('continues only the original 5sing download with the same validator (%s)', async (mode) => {
  const id = 'bz_42'
  const source = remoteTrack('FS', id, 'Song', 'Singer')[0]
  const job = {}
  let resolutions = 0
  const requested: string[] = []
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const u = new URL(input)
    if (u.hostname === 'service.5sing.kugou.com') {
      const songid = u.searchParams.get('songid')
      return Response.json({
        code: 1000,
        success: true,
        data: {
          songid,
          songtype: 'bz',
          lqurl: 'https://cdn.kugou.com/' + ++resolutions + '.mp3'
        }
      })
    }
    const h = new Headers(init.headers)
    requested.push(u.pathname)
    const headers = { etag: '"v1"', 'content-type': 'audio/mpeg' }
    if (!h.has('range')) return new Response('ID3-Song', { headers })
    expect(h.get('range')).toBe('bytes=4-')
    expect(h.get('if-range')).toBe(mode === 'other tag' ? '"v2"' : '"v1"')
    if (mode === 'denied') return new Response(null, { status: 403 })
    if (mode === 'missing' && resolutions === 1) return new Response(null, { status: 410 })
    if (mode === 'changed') return new Response('ID3-NewFile', { headers: { ...headers, etag: '"v2"' } })
    return new Response('Song', { status: 206, headers: { ...headers, 'content-range': 'bytes 4-7/8' } })
  })
  const first = await stream(source, null, signal, 128000, 'download', false, false, undefined, job)
  expect(await first.text()).toBe('ID3-Song')
  if (mode === 'expired') vi.setSystemTime(Date.now() + 31000)
  const next = stream(
    mode === 'other id' ? remoteTrack('FS', 'bz_43', 'Song', 'Singer')[0] : source,
    'bytes=4-',
    signal,
    mode === 'other tier' ? 320000 : 128000,
    'download',
    false,
    false,
    mode === 'other tag' ? '"v2"' : '"v1"',
    mode === 'other job' ? {} : job
  )
  if (mode === 'denied') await expect(next).rejects.toThrow(NotAvailable)
  else {
    const part = await next
    expect(part.status).toBe(mode === 'changed' ? 200 : 206)
    expect(await part.text()).toBe(mode === 'changed' ? 'ID3-NewFile' : 'Song')
  }
  const same = ['resume', 'denied', 'changed'].includes(mode)
  expect(resolutions).toBe(same ? 1 : 2)
  expect(requested).toEqual([
    '/1.mp3',
    ...(mode === 'missing' ? ['/1.mp3'] : []),
    same ? '/1.mp3' : '/2.mp3'
  ])
})

it.each([
  'upgrade',
  'reuse',
  'unrelated',
  'expired',
  'denial',
  'wrong id',
  'no id',
  'play',
  'preview',
  'gone'
])('limits 5sing companion tiers to their original authorized upgrade (%s)', async (mode) => {
  const song = remoteTrack('FS', 'bz_42', 'Song', 'Singer')[0]
  const original = {},
    upgrade = {}
  let queries = 0
  const files: string[] = []
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.hostname === 'service.5sing.kugou.com') {
      ++queries
      return Response.json({
        success: true,
        code: 0,
        data: {
          songtype: 'bz',
          songid: mode === 'no id' ? undefined : u.searchParams.get('songid'),
          lqurl: 'https://cdn.kugou.com/a.mp3',
          hqurl:
            'https://cdn.kugou.com/' +
            (queries > 1 ? 'fresh' : mode === 'preview' ? 'preview' : 'high') +
            '.mp3'
        }
      })
    }
    files.push(u.pathname)
    if (u.pathname === '/high.mp3' && ['denial', 'gone'].includes(mode))
      return new Response(null, { status: mode === 'gone' ? 410 : 403 })
    return new Response('ID3-Audio', { headers: { etag: '"test"', 'content-type': 'audio/mpeg' } })
  })
  await (
    await stream(
      song,
      null,
      signal,
      128000,
      mode === 'play' ? 'play' : 'download',
      false,
      false,
      undefined,
      original
    )
  ).body?.cancel()
  if (mode === 'expired') vi.setSystemTime(Date.now() + 31000)
  const next = () =>
    stream(
      mode === 'wrong id' ? remoteTrack('FS', 'bz_51', 'Song', 'Singer')[0] : song,
      null,
      signal,
      'master',
      'download',
      false,
      false,
      undefined,
      upgrade,
      mode === 'unrelated' ? {} : original
    )
  if (mode === 'denial') await expect(next()).rejects.toThrow(NotAvailable)
  else await (await next()).body?.cancel()
  if (mode === 'reuse') await (await next()).body?.cancel()
  const used = ['upgrade', 'denial', 'reuse', 'gone'].includes(mode)
  expect(queries).toBe(['upgrade', 'denial'].includes(mode) ? 1 : 2)
  expect(files).toEqual([
    '/a.mp3',
    ...(used ? ['/high.mp3'] : []),
    ...(queries === 2 ? ['/fresh.mp3'] : [])
  ])
})
it.each(['allowed', 'mismatch', 'missing', 'trial'])(
  'only binds the selected Qianqian file checksum (%s)',
  async (mode) => {
    const song = remoteTrack('QI', 'T100', 'Song', 'Singer', '', 60)[0]
    const filemd5 = 'a'.repeat(32)
    vi.stubGlobal('fetch', async (input: string) =>
      new URL(input).hostname === 'music.91q.com'
        ? Response.json({
            errno: 22000,
            data: {
              TSID: mode === 'mismatch' ? 'T200' : 'T100',
              duration: 60,
              size: mode === 'missing' ? undefined : 1000,
              filemd5,
              path: 'https://audio04.dmhmusic.com/song.mp3',
              isTrial: mode === 'trial'
            }
          })
        : new Response('ID3-Song', { headers: { 'content-type': 'audio/mpeg' } })
    )
    const media = stream(song, null, signal, 128000, 'download')
    if (mode === 'mismatch' || mode === 'trial') await expect(media).rejects.toThrow(NotAvailable)
    else {
      const response = await media
      expect(renditionChecksums.get(response)).toBe(mode === 'allowed' ? filemd5 : undefined)
      await response.body?.cancel()
    }
  }
)
it.each(['ok', 'missing', 'different', 'denied', 'error', 'preview'])(
  'checks YinYueTai detail and identity (%s)',
  async (mode) => {
    const t = remoteTrack('YY', '15', 'Video', 'Artist', '', 30, true)[0]
    vi.stubGlobal('fetch', async () =>
      Response.json({
        code: mode === 'error' ? 401 : 0,
        data:
          mode === 'missing'
            ? null
            : {
                canDownload: mode !== 'denied',
                id: mode === 'different' ? 99 : 15,
                fullClip: {
                  duration: 30,
                  urls: [
                    { streamType: 1, url: 'https://cdn.yinyuetai.com/v.mp4', isPreview: mode === 'preview' }
                  ]
                }
              }
      })
    )
    const link = resolveMedia(t, signal, 1080, 'download')
    if (mode === 'ok') await expect(link).resolves.toContain('/v.mp4')
    else if (mode === 'missing') await expect(link).rejects.toMatchObject({ detail: 'yy-missing' })
    else await expect(link).rejects.toThrow(NotAvailable)
  }
)
it.each(
  (['play', 'download'] as const).flatMap((purpose) =>
    ['https', 'http', 'loop', 'unknown', 'preview', 'login'].map((mode) => ({ purpose, mode }))
  )
)(
  'validates redirects before resuming a confirmed Qishui rendition ($purpose, $mode)',
  async ({ purpose, mode }) => {
    const t = remoteTrack('QS', '52', 'Song', 'Singer', 'Album', 180)[0]
    const requested: string[] = []
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const u = new URL(input)
      if (u.hostname === 'beta-luna.douyin.com')
        return Response.json({
          seo_track: { track: { id: '52', duration: 180000 } },
          track_player: { url_player_info: 'https://vod-luna.douyin.com/song' }
        })
      if (u.hostname === 'vod-luna.douyin.com')
        return Response.json({
          Result: {
            Data: {
              PlayInfoList: [
                {
                  Quality: 'medium',
                  Duration: 180,
                  MainPlayUrl: 'https://v.douyinvod.com/one',
                  BackupPlayUrl: 'https://v.douyinvod.com/two'
                }
              ]
            }
          }
        })
      requested.push(u.href)
      expect(new Headers(init.headers).get('range')).toBe('bytes=512-')
      if (u.pathname === '/one') {
        const location =
          mode === 'loop'
            ? '/one'
            : mode === 'unknown'
              ? 'https://invalid.example/audio'
              : mode === 'login' || mode === 'preview'
                ? '/' + mode + '/audio'
                : mode + '://b.douyinvod.com/new'
        return new Response(null, { status: 302, headers: { location, 'content-type': 'text/html' } })
      }
      return new Response(new Uint8Array(999488), {
        status: 206,
        headers: {
          'content-type': 'audio/mp4',
          'content-range': 'bytes 512-999999/1000000',
          etag: '"song"'
        }
      })
    })
    const task = stream(t, 'bytes=512-', signal, 128000, purpose, false, false, purpose === 'download' ? '"song"' : undefined)
    if (mode === 'login' || mode === 'preview') {
      await expect(task).rejects.toThrow(NotAvailable)
      expect(requested).toEqual(['https://v.douyinvod.com/one'])
    } else {
      const response = await task
      expect(response.status).toBe(206)
      expect(requested).toEqual([
        'https://v.douyinvod.com/one',
        ['http', 'https'].includes(mode) ? 'https://b.douyinvod.com/new' : 'https://v.douyinvod.com/two'
      ])
      await response.body?.cancel()
    }
  }
)
