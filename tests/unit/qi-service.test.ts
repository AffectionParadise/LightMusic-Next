import { it, afterEach, vi, expect } from 'vitest'
import { qiVideo, qiManifest, releaseVideos } from '../../src/services/media/qiVideo'
import { querySource } from '../../src/services/providers'
import { discover } from '../../src/services/catalogue/discover'
import { stream, lyrics } from '../../src/services/online'
import { remoteTrack } from '../../src/services/media/remote'
import { NotAvailable } from '../../src/services/media/mediaSources'

const sig = () => AbortSignal.timeout(4000)
afterEach(() => {
  releaseVideos()
  vi.unstubAllGlobals()
})
const song = {
  TSID: 't12',
  title: '夜曲',
  artist: [{ name: '示例', artistCode: 's1' }],
  duration: 180,
  isVip: 0
}
it('keeps QI search terms and pages intact and checks each play, download and lyric permission separately', async () => {
  const fetcher = vi.fn(async (input: string | URL) => {
    const url = new URL(input)
    if (url.pathname === '/v1/search') {
      expect(url.searchParams.get('word')).toBe('夜曲 & 旅行')
      expect(url.searchParams.get('pageNo')).toBe('2')
      expect(url.searchParams.get('type')).toBe('1')
      expect(url.searchParams.has('sign')).toBe(true)
      return Response.json({ errno: 22000, data: { typeTrack: [song] } })
    }
    if (url.pathname === '/v1/song/info')
      return Response.json({
        errno: 22000,
        data: [{ ...song, lyric: 'https://static-qianqian.taihe.com/demo.lrc' }]
      })
    if (url.hostname === 'static-qianqian.taihe.com') return new Response('[00:02.00]夜曲')
    if (url.hostname === 'audio04.dmhmusic.com')
      return new Response('ID3', { headers: { 'content-type': 'audio/mpeg' } })
    expect(url.pathname).toBe('/v1/song/tracklink')
    expect(url.searchParams.get('TSID')).toBe(song.TSID)
    return Response.json({
      errno: 22000,
      data: { ...song, canDownload: false, path: 'https://audio04.dmhmusic.com/demo.mp3' }
    })
  })
  vi.stubGlobal('fetch', fetcher)
  const [t] = await querySource('QI', '夜曲 & 旅行', 2, sig())
  expect(t.artist).toBe('示例')
  expect(t.remote).not.toHaveProperty('isVip')
  expect((await lyrics(t, sig()))?.lyric).toContain('夜曲')
  expect(await (await stream(t, null, sig())).text()).toBe('ID3')
  await expect(stream(t, null, sig(), 128000, 'download')).rejects.toMatchObject({
    detail: 'audio-download'
  })
  expect(fetcher.mock.calls.filter(([u]) => new URL(u).host === 'audio04.dmhmusic.com')).toHaveLength(1)
})
it('keeps QI index modules separate, and respects album and playlist page boundaries', async () => {
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    const trackList = Array.from({ length: 32 }, (_, i) => ({ ...song, TSID: 'm' + i }))
    const data = url.pathname.endsWith('/index')
      ? [
          { module_name: '推荐歌单', result: [{ id: 'a1', title: '歌单' }] },
          { module_name: '新歌推荐', result: [song] }
        ]
      : url.pathname.endsWith('/search/sug')
        ? ['新歌', '新歌', '旅行']
        : url.pathname.endsWith('/album/info')
          ? { trackList }
          : {
              trackList: trackList.slice((Number(url.searchParams.get('pageNo')) - 1) * 30),
              trackCount: 32
            }
    return Response.json({ errno: 22000, data })
  })
  expect((await discover('recommended', '', 1, sig(), 'QI')).items[0].id).toBe('a1')
  expect((await discover('new', '', 1, sig(), 'QI')).songs).toHaveLength(1)
  expect((await discover('suggest', '新', 1, sig(), 'QI')).notes).toEqual(['新歌', '旅行'])
  for (const kind of ['albumId', 'playlistId'] as const) {
    const p = await discover(kind, 'a1', 2, sig(), 'QI')
    expect(p).toMatchObject({ more: false, total: 32 })
    expect(p.songs.map((t) => t.remote?.id)).toEqual(['m30', 'm31'])
  }
})
const segment = 'https://video01.dmhmusic.com/movie/1.ts?temporary=private'
const raw = '#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:9.1,\n' + segment + '\n#EXT-X-ENDLIST'
const movie = (asset = 'v1') => remoteTrack('QI', asset, '示例', '歌手', 'MV', 30, true)[0]
it('only exposes opaque video tokens scoped to the selected QI item and playback session', async () => {
  const fetcher = vi.fn(async (input: string | URL) => {
    const u = new URL(input)
    if (u.hostname === 'music.91q.com')
      return Response.json({
        errno: 22000,
        data: [
          {
            assetCode: 'v1',
            allRate: [{ resolution: 'r720', path: 'https://api-m3u8.dmhmusic.com/m.m3u8' }]
          }
        ]
      })
    if (u.hostname === 'api-m3u8.dmhmusic.com') return new Response(raw)
    expect(u.href).toBe(segment)
    return new Response('video data', { headers: { 'content-type': 'video/mp2t' } })
  })
  vi.stubGlobal('fetch', fetcher)
  const t = movie()
  const text = await (await qiVideo(t, 'index.m3u8', 720, sig())).text()
  expect(text).not.toMatch(/dmhmusic|private|https:/)
  const token = text
    .split('\n')
    .find((s) => s.startsWith('light://'))!
    .split('/')
    .pop()!
  await expect(qiVideo(movie('other'), token, 720, sig())).rejects.toThrow(NotAvailable)
  expect(await (await qiVideo(t, token, 720, sig())).text()).toBe('video data')
  releaseVideos()
  await expect(qiVideo(t, token, 720, sig())).rejects.toThrow(NotAvailable)
  expect(fetcher).toHaveBeenCalledTimes(3)
})
it.each([
  '#EXT-X-KEY:METHOD=AES-128\n' + segment,
  'https://other.invalid/a.ts',
  'https://user@video01.dmhmusic.com/a.ts',
  'https://video01.dmhmusic.com/a.m3u8',
  'file:///a.ts',
  '#EXT-X-MAP:URI="a.ts"',
  'http://video01.dmhmusic.com/a.ts'
])('rejects untrusted or protected QI segments (%s)', (entry) => {
  expect(() => qiManifest(movie().id, raw.replace(segment, entry))).toThrow(NotAvailable)
})
it('never fetches a lyric file from another host or for a different QI identifier', async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      errno: 22000,
      data: [
        { TSID: 'a', lyric: 'https://elsewhere.invalid/a.lrc' },
        { TSID: 'b', lyric: 'https://static-qianqian.taihe.com/b.lrc' }
      ]
    })
  )
  vi.stubGlobal('fetch', fetcher)
  expect(await lyrics(remoteTrack('QI', 'a', '歌名', '示例')[0], sig())).toBeUndefined()
  expect(fetcher).toHaveBeenCalledTimes(1)
})
