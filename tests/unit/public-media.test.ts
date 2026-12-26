import { it, expect, vi, afterEach } from 'vitest'
import { resolveMedia, mediaHost, NotAvailable } from '../../src/services/media/mediaSources'
import { stream, lyrics } from '../../src/services/online'
import { parseLyric } from '../../src/core/lyrics'
import type { Local } from '../../src/shared/model'
const signal = new AbortController().signal
function track(source: string, video = false): Local {
  return {
    id: source,
    title: '一',
    artist: '二',
    album: '三',
    format: source,
    source,
    remote: { id: '25' },
    duration: 190,
    video
  }
}
afterEach(() => {
  vi.unstubAllGlobals()
})
const free = { need_purchase: false, need_vip: false }
const levels = {
  medium: { play_detail: free, download_detail: free },
  higher: { play_detail: free, download_detail: { need_vip: true, need_purchase: false } }
}
function soda(
  label: Record<string, unknown> = {},
  other: Record<string, unknown> = {},
  player = 'https://vod-luna.douyin.com/media'
) {
  const fetch = vi.fn(async (input: string) => {
    if (input.startsWith('https://beta-luna.douyin.com/'))
      return Response.json({
        seo_track: { track: { id: '25', duration: 190000, label_info: { quality_map: levels, ...label } } },
        track_player: { url_player_info: player }
      })
    if (input === player)
      return Response.json({
        Result: {
          Data: {
            PlayInfoList: ['medium', 'higher'].map((Quality) => ({
              Quality,
              Duration: 190,
              MainPlayUrl: 'https://v.douyinvod.com/' + Quality + '.m4a',
              ...other
            }))
          }
        }
      })
    throw Error('Unexpected network request')
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}
it('selects Qishui playback and download tiers independently', async () => {
  soda()
  expect(await resolveMedia(track('QS'), signal, 320000, 'play')).toContain('higher.m4a')
  expect(await resolveMedia(track('QS'), signal, 320000, 'download')).toContain('medium.m4a')
  soda({ only_vip_download: true })
  await expect(resolveMedia(track('QS'), signal, 320000, 'download')).rejects.toMatchObject({
    detail: 'audio-download'
  })
  soda({ quality_only_vip_can_download: ['medium'] })
  await expect(resolveMedia(track('QS'), signal, 128000, 'download')).rejects.toMatchObject({
    detail: 'audio-download'
  })
  const fetch = soda({ only_vip_download: true }, { canDownload: false })
  await expect(resolveMedia(track('QS'), signal, 320000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('reports a 30 second Qishui preview even when only the higher tier was listed', async () => {
  const fetch = soda({}, { Quality: 'higher', Duration: 30.001 })
  for (const purpose of ['play', 'download'] as const) {
    await expect(resolveMedia(track('QS'), signal, 128000, purpose)).rejects.toMatchObject({
      detail: 'preview'
    })
  }
  expect(fetch).toHaveBeenCalledTimes(4)
})
it('ignores SEO labels while rejecting gated, encrypted, truncated or untrusted media', async () => {
  for (const flags of [
    { only_vip_playable: true },
    { need_purchase: true },
    { quality_map: {} },
    { quality_only_vip_can_play: ['medium', 'higher'] }
  ]) {
    const fetch = soda(flags)
    await expect(resolveMedia(track('QS'), signal, 320000, 'play')).resolves.toContain('higher.m4a')
    expect(fetch).toHaveBeenCalledTimes(2)
  }
  for (const row of [
    { isVip: true },
    { EncryptionMethod: 'protected' },
    { PlayAuth: 'required' },
    { Duration: 25 },
    { IsTrial: true },
    { MainPlayUrl: 'https://example.org/a.mp3' }
  ]) {
    soda({}, row)
    await expect(resolveMedia(track('QS'), signal, 320000, 'play')).rejects.toBeInstanceOf(NotAvailable)
  }
  const fetch = soda({}, {}, 'https://vod-luna.douyin.com.example.org/a')
  await expect(resolveMedia(track('QS'), signal, 320000, 'play')).rejects.toBeInstanceOf(NotAvailable)
  expect(fetch).toHaveBeenCalledTimes(1)
})
it('validates a confirmed Qishui audio file even when the cache labels it video/mp4', async () => {
  const request = soda()
  const real = request.getMockImplementation()!
  let login = false
  request.mockImplementation(async (input) => {
    if (!String(input).startsWith('https://v.douyinvod.com/')) return real(input)
    return new Response(login ? '<html>login</html>' : '0000ftypM4A ', {
      headers: { 'content-type': 'video/mp4' }
    })
  })
  const response = await stream(track('QS'), null, signal, 128000, 'download')
  expect(response.headers.get('content-type')).toBe('audio/mp4')
  await response.body?.cancel()
  login = true
  await expect(stream(track('QS'), null, signal, 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
})
it('loads Li Zhi standard lyrics in seconds and retains support for legacy LRC', async () => {
  const request = vi.fn(async (input: string) => {
    expect(String(input)).toBe('https://www.lizhinb.com/api/v1/music/lyrics/25?quality=standard')
    return Response.json({
      lines: [
        { time: 0, text: '标题' },
        { time: 48.71, text: '第一行' },
        { time: '65.9', text: '第二行' },
        { time: 69, text: '' },
        { time: null, text: '跳过' },
        { time: 'bad', text: '跳过' },
        { time: -1, text: '跳过' }
      ]
    })
  })
  vi.stubGlobal('fetch', request)
  const raw = (await lyrics(track('LZ')))?.lyric
  expect(raw).toContain('[01:05.900]第二行')
  expect(parseLyric(raw || '').map((l) => [l.time, l.text, l.endTime])).toEqual([
    [0, '标题', undefined],
    [48.71, '第一行', undefined],
    [65.9, '第二行', 69]
  ])
  request.mockImplementationOnce(async () => Response.json({ data: { lyrics: '[00:01]旧格式' } }))
  expect((await lyrics(track('LZ')))?.lyric).toBe('[00:01]旧格式')
  request.mockImplementationOnce(async () => Response.json({ lines: [], plain: '没有时间轴' }))
  expect((await lyrics(track('LZ')))?.lyric).toBe('没有时间轴')
  expect(await lyrics(track('LZ', true))).toBeUndefined()
  expect(request).toHaveBeenCalledTimes(3)
})
it('keeps LZ session data inside one origin and selects the free video episode', async () => {
  const calls: string[] = []
  const fetch = vi.fn(async (input: string | URL, init: RequestInit) => {
    const url = new URL(input)
    const h = new Headers(init.headers)
    calls.push(url.pathname)
    if (url.hostname === 'media.tinglizhi.com') {
      expect(h.get('Referer')).toBe('https://www.lizhinb.com/')
      expect(h.get('Origin')).toBe('https://www.lizhinb.com')
      expect(h.has('Cookie')).toBe(false)
      expect(h.has('X-CSRF-TOKEN')).toBe(false)
      return new Response('audio', {
        status: 206,
        headers: { 'Content-Type': 'audio/mp4', 'content-range': 'bytes 0-4/1024' }
      })
    }
    expect(url.origin).toBe('https://www.lizhinb.com')
    expect(init.redirect).toBe('manual')
    if (url.pathname.endsWith('videos/25'))
      return Response.json({ episodes: [{ id: 32, lines: ['free'] }] })
    if (url.pathname.endsWith('session'))
      return Response.json(
        { csrf: 'test', qualities: ['standard'] },
        { headers: { 'Set-Cookie': 'sample=fake; Path=/; Secure; HttpOnly' } }
      )
    expect(h.get('Cookie')).toBe('sample=fake')
    expect(h.get('X-CSRF-TOKEN')).toBe('test')
    expect(JSON.parse(String(init.body))).toEqual(
      url.pathname.endsWith('music/play')
        ? { trackId: 25, quality: 'standard', compact: true }
        : { episodeId: 32, line: 'free' }
    )
    return Response.json({ url: 'https://media.tinglizhi.com/test.m4a' })
  })
  vi.stubGlobal('fetch', fetch)
  const saved = track('LZ')
  saved.remote!.canDownload = 0
  await expect(resolveMedia(saved, signal, 128000, 'download')).resolves.toBe(
    'https://media.tinglizhi.com/test.m4a'
  )
  expect(calls.at(-1)).toBe('/api/v1/music/play')
  const response = await stream(track('LZ'), 'bytes=0-4', signal, 128000, 'play')
  expect(response.status).toBe(206)
  await response.body?.cancel()
  await resolveMedia(track('LZ', true), signal, 720, 'play')
  expect(calls.at(-1)).toBe('/api/v1/video/play')
  fetch
    .mockImplementationOnce(async () => Response.json({ episodes: [{ id: 32, lines: ['free'] }] }))
    .mockImplementationOnce(async () =>
      Response.json({ csrf: 'test' }, { headers: { 'Set-Cookie': 'sample=fake; Path=/' } })
    )
    .mockImplementationOnce(async () => Response.json({ message: '请先登录后观看。' }, { status: 403 }))
  await expect(resolveMedia(track('LZ', true), signal, 720, 'play')).rejects.toMatchObject({
    detail: 'login'
  })
  expect(mediaHost('LZ', new URL('https://tinglizhi.com/test'))).toBe(false)
})
it('declines unlisted video lines and protected ME audio', async () => {
  const fetch = vi.fn(async (input: string) =>
    input.includes('/videos/')
      ? Response.json({ episodes: [{ id: 32, lines: ['other'] }] })
      : input.endsWith('a.m3u8')
        ? new Response(
            '#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd:ref"\n#EXTINF:190,\na.ts\n#EXT-X-ENDLIST'
          )
        : Response.json({ info: { sound: { soundurl: 'https://www.missevan.com/a.m3u8', download: 1 } } })
  )
  vi.stubGlobal('fetch', fetch)
  await expect(resolveMedia(track('LZ', true), signal, 720, 'play')).rejects.toBeInstanceOf(NotAvailable)
  await expect(stream(track('ME'), null, signal, 128000, 'play')).rejects.toMatchObject({
    detail: 'protected'
  })
  expect(fetch).toHaveBeenCalledTimes(3)
})
