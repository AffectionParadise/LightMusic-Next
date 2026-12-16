import { it, expect, vi, afterEach } from 'vitest'
import { resolveMedia, mediaHost, NotAvailable } from '../src/services/mediaSources'
import { stream } from '../src/services/online'
import type { Local } from '../src/shared/model'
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
it('selects the highest allowed quality independently for playback and download', async () => {
  soda()
  expect(await resolveMedia(track('QS'), signal, 320000, 'play')).toContain('higher.m4a')
  expect(await resolveMedia(track('QS'), signal, 320000, 'download')).toContain('medium.m4a')
  const fetch = soda({ only_vip_download: true })
  await expect(resolveMedia(track('QS'), signal, 320000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(fetch).toHaveBeenCalledTimes(1)
})
it('stops before gated, encrypted, truncated or untrusted media', async () => {
  for (const flags of [
    { only_vip_playable: true },
    { need_purchase: true },
    { quality_map: {} },
    { quality_only_vip_can_play: ['medium', 'higher'] }
  ]) {
    const fetch = soda(flags)
    await expect(resolveMedia(track('QS'), signal, 320000, 'play')).rejects.toBeInstanceOf(NotAvailable)
    expect(fetch).toHaveBeenCalledTimes(1)
  }
  for (const row of [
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
it('keeps LZ session data inside one origin and selects the free video episode', async () => {
  const calls: string[] = []
  const fetch = vi.fn(async (input: string | URL, init: RequestInit) => {
    const url = new URL(input)
    const h = new Headers(init.headers)
    calls.push(url.pathname)
    if (url.hostname === 'media.tinglizhi.com') {
      expect(h.has('Cookie')).toBe(false)
      expect(h.has('X-CSRF-TOKEN')).toBe(false)
      return new Response('audio', { status: 206, headers: { 'Content-Type': 'audio/mp4' } })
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
  await expect(resolveMedia(track('LZ'), signal, 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(calls.length).toBe(0)
  const response = await stream(track('LZ'), 'bytes=0-4', signal, 128000, 'play')
  expect(response.status).toBe(206)
  await response.body?.cancel()
  await resolveMedia(track('LZ', true), signal, 720, 'play')
  expect(calls.at(-1)).toBe('/api/v1/video/play')
  expect(mediaHost('LZ', new URL('https://tinglizhi.com/test'))).toBe(false)
})
it('declines unlisted video lines and protected ME audio', async () => {
  const fetch = vi.fn(async (input: string) =>
    input.includes('/videos/')
      ? Response.json({ episodes: [{ id: 32, lines: ['other'] }] })
      : Response.json({ info: { sound: { soundurl: 'https://www.missevan.com/a.m3u8', download: 1 } } })
  )
  vi.stubGlobal('fetch', fetch)
  await expect(resolveMedia(track('LZ', true), signal, 720, 'play')).rejects.toBeInstanceOf(NotAvailable)
  await expect(stream(track('ME'), null, signal, 128000, 'play')).rejects.toBeInstanceOf(NotAvailable)
  expect(fetch).toHaveBeenCalledTimes(2)
})
