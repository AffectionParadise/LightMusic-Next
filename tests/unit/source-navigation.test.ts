import { it, expect, vi, afterEach } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { forumListings } from '../../src/services/catalogue/forumCatalogue'
import { pageFor } from '../../src/services/providers'
import { remoteTrack } from '../../src/services/media/remote'
import { stream } from '../../src/services/online'
import { NotAvailable } from '../../src/services/media/mediaSources'
import { relatedTerm, videoParent } from '../../src/shared/related'

const signal = () => new AbortController().signal
afterEach(() => vi.unstubAllGlobals())
const reply = (data: unknown) => Response.json(data)
const qq = (data: unknown) => reply({ code: 0, req: { code: 0, data } })
function stub(request: (url: URL, headers: Headers) => Response) {
  const fetch = vi.fn(async (url: string | URL, init?: RequestInit) =>
    request(new URL(url), new Headers(init?.headers))
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

it('reads HF chart title first, standalone credits separately and GG artist first', () => {
  const hf = forumListings(
    'HF',
    '<li class="thread"><a href="/music/12">月光 - 林一 [FLAC]</a></li><li class="abc-songlist-item"><a href="/music/13">云 - Live</a><span class="small"><b class="text-muted">阿云</b></span></li><a href="https://evil.example/music/33">坏链接</a><a href="/music/12">重复</a>'
  )
  expect(hf.map((t) => [t.artist, t.title])).toEqual([
    ['林一', '月光'],
    ['阿云', '云 - Live']
  ])
  const gg = forumListings(
    'GG',
    '<ul class="text-middle break-all"><li><a href="thread-1.htm">当前</a><a href="thread-2.htm">阿云《云》[MP3]</a></li></ul><div class="comment"><a href="thread-3.htm">评论</a></div>',
    '1'
  )
  expect(gg.map((t) => [t.artist, t.title])).toEqual([['阿云', '云']])
  expect(
    forumListings('GG', '<li class="thread"><a href="/thread-93.htm">密码错误请使用找回密码重置</a></li>')
  ).toHaveLength(0)
})
it('HF related follows only its own singer link and omits the current song', async () => {
  const paths: string[] = []
  stub((u) => {
    paths.push(u.pathname)
    return new Response(
      paths.length === 1
        ? '<a href="https://evil.example/singer/8">外部</a><a href="/singer/17">歌手</a>'
        : '<a href="/music/1">旧</a><a href="/music/9">新</a>'
    )
  })
  const r = await discover('related', 'song.1', 1, signal(), 'HF')
  expect(paths).toEqual(['/music/1', '/singer/17'])
  expect(r.songs.map((t) => t.remote?.id)).toEqual(['9'])
})
it.each([true, false])('QQ recommendations retain the other section on error (songs %s)', async (songs) => {
  const ids: number[] = []
  stub((u) => {
    const { method, param } = JSON.parse(u.searchParams.get('data')!).req
    if (method === 'get_song_detail_yqq') return qq({ track_info: { id: 772 } })
    ids.push(param.songid ?? param.song_id)
    if (songs && method === 'get_simsongs')
      return qq({
        songInfoList: [
          { mid: 'testMID', title: '原曲' },
          { mid: 'nextMID', title: '月', pay: { pay_down: 1 } }
        ]
      })
    if (!songs && method === 'get_related_gedan') return qq({ vec_gedan: [{ tid: 45, dissname: '歌单' }] })
    return reply({ code: 1 })
  })
  const r = await discover('related', 'song.testMID', 1, signal(), 'QQ')
  expect(ids).toEqual([772, 772])
  if (songs) {
    expect(r.songs.map((t) => t.remote?.id)).toEqual(['nextMID'])
    expect(r.songs[0].remote).not.toHaveProperty('payDown')
    r.songs[0].remote!.mediaMid = 'nextMID'
    const media = vi.fn(async () => qq({ midurlinfo: [{ songmid: 'nextMID', canDownload: false }] }))
    vi.stubGlobal('fetch', media)
    await expect(stream(r.songs[0], null, signal(), 128000, 'download')).rejects.toBeInstanceOf(
      NotAvailable
    )
    expect(media).toHaveBeenCalledTimes(1)
  } else expect(r.items).toMatchObject([{ kind: 'playlist', id: '45' }])
})

it('BI paginates parts and resolves only the matching video and cid for play and download', async () => {
  let stale = false
  const calls: string[] = []
  const pages = Array.from({ length: 31 }, (_, i) => ({
    page: i + 1,
    cid: 200 + i,
    part: '曲目' + i,
    duration: 63
  }))
  stub((u, h) => {
    if (u.pathname.endsWith('/nav'))
      return reply({
        data: {
          wbi_img: {
            img_url: 'https://i0.hdslb.com/bfs/wbi/' + 'a'.repeat(32) + '.png',
            sub_url: 'https://i0.hdslb.com/bfs/wbi/' + 'b'.repeat(32) + '.png'
          }
        }
      })
    if (u.pathname.endsWith('pagelist')) return reply({ code: 0, data: pages })
    if (u.pathname.endsWith('/view'))
      return reply({
        code: 0,
        data: { cid: 200, pages: stale ? pages.slice(0, 30) : pages, rights: { download: 1 } }
      })
    if (u.pathname.endsWith('playurl')) {
      calls.push(u.searchParams.get('bvid') + ' ' + u.searchParams.get('cid'))
      return reply({
        data: {
          timelength: 63000,
          durl: [
            {
              url: 'https://a.bilivideo.com/file.mp4',
              backup_url: ['https://outside.invalid/file', 'https://b.bilivideo.com/file.mp4']
            }
          ]
        }
      })
    }
    calls.push(u.hostname + ' ' + h.get('range'))
    return u.hostname.startsWith('a.')
      ? new Response(null, { status: 503 })
      : new Response('media', { headers: { 'Content-Type': 'video/mp4' } })
  })
  const list = await discover('partsId', 'BV112233', 2, signal(), 'BI')
  expect(list).toMatchObject({ total: 31, more: false })
  expect(list.songs).toHaveLength(1)
  const t = list.songs[0]
  expect(t.remote?.id).toBe('BV112233_p31_230')
  expect(pageFor(t)).toBe('https://www.bilibili.com/video/BV112233?p=31')
  const display = { ...t, resourceId: String(t.remote?.id) }
  expect(videoParent(display)).toBe('BV112233')
  expect(relatedTerm(display)).toBe('video.BV112233')
  for (const purpose of ['play', 'download'] as const) {
    const range = purpose === 'play' ? 'bytes=10-42' : null
    expect(await (await stream(t, range, signal(), 720, purpose)).text()).toBe('media')
    expect(calls.splice(0)).toEqual([
      'BV112233 230',
      'a.bilivideo.com ' + range,
      'b.bilivideo.com ' + range
    ])
  }
  stale = true
  await expect(stream(t, null, signal(), 720, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(calls).toEqual([])
})
it('QQ skips duplicate and preview mirrors, reuses a working node for seeks and refreshes downloads', async () => {
  const names: string[] = []
  stub((u) => {
    names.push(u.hostname)
    if (u.hostname === 'u.y.qq.com')
      return qq({
        midurlinfo: [{ purl: 'file.m4a', canDownload: 1 }],
        sip: [
          'https://a.qqmusic.qq.com/',
          'https://a.qqmusic.qq.com/',
          'https://p.qqmusic.qq.com/trial/',
          'https://b.qqmusic.qq.com/'
        ]
      })
    if (u.hostname.startsWith('a.')) throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } })
    return new Response('test', { headers: { 'content-type': 'audio/mp4' } })
  })
  const t = remoteTrack('QQ', 'abc123', '歌', '歌手')[0]
  t.remote!.mediaMid = 'file123'
  for (const purpose of ['play', 'play', 'download'] as const)
    expect(await (await stream(t, null, signal(), 128000, purpose, true)).text()).toBe('test')
  const resolve = ['u.y.qq.com', 'a.qqmusic.qq.com', 'b.qqmusic.qq.com']
  expect(names).toEqual([...resolve, 'b.qqmusic.qq.com', ...resolve])
})
it.each([403, 429, 451, 200])(
  'BI never changes node after a restricted or invalid response (%s)',
  async (status) => {
    const mock = stub((u) =>
      u.pathname.endsWith('/url')
        ? reply({ data: { cdns: ['https://a.bilivideo.com/audio', 'https://b.bilivideo.com/audio'] } })
        : new Response('denied', { status, headers: { 'content-type': 'text/html' } })
    )
    const t = remoteTrack('BI', 1, '音乐', '作者')[0]
    await expect(stream(t, null, signal())).rejects.toThrow()
    expect(mock).toHaveBeenCalledTimes(2)
    await expect(stream(t, null, signal(), 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
    // Downloads re-read the audio detail but cannot contact either CDN without a matching SID and size.
    expect(mock).toHaveBeenCalledTimes(3)
  }
)
it('stops trying mirrors on cancellation', async () => {
  const controller = new AbortController()
  const mock = stub((u) => {
    if (u.pathname.endsWith('/url'))
      return reply({ data: { cdns: ['https://a.bilivideo.com/audio', 'https://b.bilivideo.com/audio'] } })
    controller.abort()
    return new Response(null, { status: 500 })
  })
  await expect(
    stream(remoteTrack('BI', 1, '音乐', '作者')[0], null, controller.signal)
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(mock).toHaveBeenCalledTimes(2)
})
