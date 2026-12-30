import { afterEach, expect, it, vi } from 'vitest'
import { remoteTrack } from '../../src/services/media/remote'
import { stream, qualityLabel } from '../../src/services/online'
import { NotAvailable } from '../../src/services/media/mediaPolicy'
import { chooseRendition } from '../../src/core/playbackChoice'

afterEach(() => vi.unstubAllGlobals())

const song = (source: string) => remoteTrack(source, '52', '测试录音', '示例歌手', '同一发行版', 4)[0]
function audio(rate: number) {
  const bytes = Buffer.alloc(rate * 500)
  bytes.write('ID3')
  return new Response(bytes, { headers: { 'content-type': 'audio/mpeg', 'content-length': String(bytes.length) } })
}

it.each([
  ['QI', 'play'], ['MG', 'play'], ['QI', 'download'], ['MG', 'download']
] as const)('%s %s 缺少 SQ 地址但仍有本曲元数据时继续取 HQ', async (source, purpose) => {
  const track = song(source)
  const rates: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = new URL(input)
    if (url.pathname === '/high.mp3') return audio(320)
    if (url.pathname.includes('resourceinfo'))
      return Response.json({ resource: [{ copyrightId: '52', contentId: '123' }] })
    if (source === 'QI') {
      const rate = url.searchParams.get('rate')!
      rates.push(rate)
      return Response.json({ errno: 22000, data: {
        TSID: '52', isVip: 0, duration: 4, canDownload: 1,
        path: rate === '320' ? 'https://audio04.dmhmusic.com/high.mp3' : ''
      } })
    }
    const rate = url.searchParams.get('toneFlag')!
    rates.push(rate)
    return Response.json({ code: '000000', data: {
      song: { copyrightId: '52', contentId: '123', duration: 4, canDownload: 1 },
      url: rate === 'HQ' ? 'https://cdn.migu.cn/high.mp3' : ''
    } })
  })
  const response = await stream(track, null, AbortSignal.timeout(4000), 999000, purpose, true)
  expect(qualityLabel(track, response)).toContain('320 kbps')
  expect(rates).toEqual(source === 'QI' ? ['3000', '320'] : ['SQ', 'HQ'])
  await response.body?.cancel()
})

it.each(['QI', 'MG'])('%s 缺少明确下载许可的空地址不能视为缺档', async source => {
  const fetcher = vi.fn(async (input: string | URL) => {
    if (new URL(input).pathname.includes('resourceinfo'))
      return Response.json({ resource: [{ copyrightId: '52', contentId: '123' }] })
    return source === 'QI'
      ? Response.json({ errno: 22000, data: { TSID: '52', isVip: 0, duration: 4, path: '' } })
      : Response.json({ code: '000000', data: { song: { copyrightId: '52', duration: 4 }, url: '' } })
  })
  vi.stubGlobal('fetch', fetcher)
  await expect(stream(song(source), null, AbortSignal.timeout(4000), 999000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(fetcher).toHaveBeenCalledTimes(source === 'QI' ? 1 : 2)
})

it.each(['QI', 'MG'])('%s 的空地址伴有试听时禁止重试其他档位', async source => {
  const fetcher = vi.fn(async (input: string | URL) => {
    const url = new URL(input)
    if (url.pathname.includes('resourceinfo'))
      return Response.json({ resource: [{ copyrightId: '52', contentId: '123' }] })
    return source === 'QI'
      ? Response.json({ errno: 22000, data: {
          TSID: '52', duration: 4, trail_audio_info: { path: 'https://audio04.dmhmusic.com/clip.mp3' }, path: ''
        } })
      : Response.json({ code: '000000', data: { song: { copyrightId: '52', duration: 4, isTrial: true }, url: '' } })
  })
  vi.stubGlobal('fetch', fetcher)
  await expect(stream(song(source), null, AbortSignal.timeout(4000), 999000)).rejects.toBeInstanceOf(NotAvailable)
  expect(fetcher).toHaveBeenCalledTimes(source === 'QI' ? 1 : 2)
})

for (const purpose of ['play', 'download'] as const) it.each([
  [999000, 'lossless', 'highest', 320],
  [320000, 'highest', 'higher', 192],
  [999000, 'lossless', 'medium', 128]
] as const)(`汽水 ${purpose} %s 请求实际只得到低码率时，比较同次返回中的 %s 和 %s`, async (level, first, second, rate) => {
  const track = song('QS')
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const u = new URL(input)
    calls.push(u.hostname)
    if (u.hostname === 'beta-luna.douyin.com')
      return Response.json({
        seo_track: { track: { id: '52', duration: 4000 } },
        track_player: { url_player_info: 'https://vod-luna.douyin.com/items' }
      })
    if (u.hostname === 'vod-luna.douyin.com')
      return Response.json({ Result: { Data: { PlayInfoList: [first, second].map(Quality => ({
        Quality, Duration: 4, MainPlayUrl: 'https://v.douyinvod.com/' + Quality + '.mp3'
      })) } } })
    return audio(u.pathname === '/' + second + '.mp3' ? rate : rate === 128 ? 64 : 128)
  })
  const response = await stream(track, null, AbortSignal.timeout(4000), level, purpose, purpose === 'play')
  expect(qualityLabel(track, response)).toContain(rate + ' kbps')
  expect(calls).toEqual(['beta-luna.douyin.com', 'vod-luna.douyin.com', 'v.douyinvod.com', 'v.douyinvod.com'])
  await response.body?.cancel()
})

it('故障换源在高档全部空缺时仍能使用独立 LQ 请求', async () => {
  const track = song('KW')
  const result = await chooseRendition(
    [track], 999000, AbortSignal.timeout(3000),
    async (_, __, request) => request === 128000 ? 'MP3 · ≈128 kbps' : undefined,
    false
  )
  expect(result).toEqual({ track, request: 128000 })
})
