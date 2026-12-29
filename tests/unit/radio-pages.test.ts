import { afterEach, expect, it, vi } from 'vitest'
import { radioLink, radioInput } from '../../src/shared/radio'
import { radioInfo } from '../../src/services/catalogue/radioInfo'
import { discover } from '../../src/services/catalogue/discover'
import { playbackRestricted } from '../../src/shared/access'
import { pageable } from '../../src/shared/catalogue'
import { publicInfo } from '../../src/main/library/library'
import { stream } from '../../src/services/online'
import { directVideoHost, mediaHost, NotAvailable } from '../../src/services/media/mediaSources'
import { remoteTrack } from '../../src/services/media/remote'

const sig = () => AbortSignal.timeout(6000)
const page = (s: string, n = 1) => discover('radioId', '123', n, sig(), s)
afterEach(() => vi.unstubAllGlobals())
it.each([
  ['NC', '123'],
  ['ME', '123'],
  ['XM', '123'],
  ['DB', '123'],
  ['DB', 'game_123'],
  ['DB', 'book_123']
])('reads %s %s links locally', (source, id) => {
  expect(radioInput(radioLink(source, id)!, 'MG')).toEqual({ source, id })
})
it('accepts radio links only on known routes and never fetches an invalid ID', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  for (const s of [
    'https://user@music.163.com/djradio?id=1',
    'https://music.163.com/#//evil.test/radio?id=1',
    'https://www.ximalaya.com.evil.test/album/2',
    'https://www.ximalaya.com/sound/2',
    'https://www.missevan.com:8080/mdrama/1',
    'file:///album/123',
    '0',
    '-1'
  ])
    expect(radioInput(s, 'NC')).toBeUndefined()
  expect(radioInput('https://music.163.com/#/djradio?id=123&share=other', 'QQ')).toEqual({
    source: 'NC',
    id: '123'
  })
  expect(radioInput('22063663', 'MG')).toEqual({ source: 'MG', id: '22063663' })
  expect(radioInput('9007199254740993', 'QQ')).toBeUndefined()
  await expect(discover('radioId', '12&x=3', 1, sig(), 'ME')).rejects.toThrow('id')
  await expect(radioInfo('XM', '123', AbortSignal.abort())).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})
it('separates NC profile counts, page counts, comment IDs and playable IDs', async () => {
  let id = 123
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const u = new URL(input)
    expect(init.method).toBe('POST')
    expect(u.search).toBe('')
    if (u.pathname === '/weapi/djradio/v2/get')
      return Response.json({
        code: 200,
        data: {
          id,
          name: '深夜电台',
          dj: { nickname: '蓝', userId: 98 },
          programCount: 50,
          desc: '<p>介绍</p><script>bad()</script>',
          category: '电台',
          secondCategory: '电台'
        }
      })
    expect(u.pathname).toBe('/weapi/dj/program/byradio')
    return Response.json({
      code: 200,
      count: 31,
      more: false,
      programs: [
        {
          id: 222,
          name: '最后一期',
          radio: { id, name: '深夜电台' },
          mainSong: { id: 88, duration: 2500, canDownload: false }
        }
      ]
    })
  })
  expect(await radioInfo('NC', '123', sig())).toMatchObject({
    ownerId: '98',
    tracks: 50,
    description: '介绍',
    tags: ['电台']
  })
  const r = await page('NC', 2)
  expect(r).toMatchObject({ total: 31, more: false })
  expect(publicInfo(r.songs[0])).toMatchObject({
    programId: '222',
    resourceId: '88',
    releaseId: '123',
    noDownload: false
  })
  id = 999
  await expect(page('NC')).rejects.toThrow('schema id')
  await expect(radioInfo('NC', '123', sig())).rejects.toThrow('schema id')
})
it('keeps drama episode order regardless of JSON order, then interviews and music, no repeated pages', async () => {
  const episodes = {
    music: [{ name: '音乐', sound_id: 89 }],
    ft: [{ name: '访谈', sound_id: 87, need_pay: 1 }],
    other: [{ name: '忽略', sound_id: 555 }],
    episode: Array.from({ length: 30 }, (_, i) => ({ name: '正剧' + i, sound_id: i + 1, duration: 10200 }))
  }
  vi.stubGlobal('fetch', async () =>
    Response.json({
      info: {
        episodes,
        drama: { id: 123, name: '风声', author: '林', user_id: 1234, tags: [{ name: '轻松' }] }
      }
    })
  )
  expect(pageable('ME', 'radioId')).toBe(true)
  expect(await radioInfo('ME', '123', sig())).toMatchObject({ tracks: 32, ownerId: '1234', tags: ['轻松'] })
  const a = await page('ME'),
    b = await page('ME', 2)
  expect(a.songs).toHaveLength(30)
  expect(a.songs[0]).toMatchObject({
    title: '正剧0',
    album: '风声',
    duration: 10.2,
    remote: { releaseId: '123' }
  })
  expect(a.more).toBe(true)
  expect(b.songs.map((t) => t.title)).toEqual(['访谈', '音乐'])
  expect(playbackRestricted(b.songs[0])).toBe(false)
  expect(b.songs[0].remote).not.toHaveProperty('needPay')
  expect(b.more).toBe(false)
  expect((await page('ME', 3)).songs).toHaveLength(0)
})
it('does not use XM metadata to fabricate a verified episode list', async () => {
  let blocked = true
  vi.stubGlobal('fetch', async (input: string) => {
    const p = new URL(input).pathname
    if (p.endsWith('simple'))
      return Response.json({
        ret: 200,
        data: {
          albumId: 123,
          albumPageMainInfo: { albumTitle: '白昼', shortIntro: '慢慢听', anchorUid: 98 }
        }
      })
    if (p.endsWith('albumInfo')) return Response.json({ ret: 200, data: { albumId: 123, trackCount: 95 } })
    return blocked
      ? Response.json({ ret: 407 })
      : Response.json({
          ret: 200,
          data: {
            trackTotalCount: 1,
            tracks: [
              {
                trackId: 345,
                anchorId: 98,
                anchorName: '云',
                albumTitle: '白昼',
                albumId: 123,
                title: '第一期',
                duration: 102,
                isPaid: 1
              }
            ]
          }
        })
  })
  expect(await radioInfo('XM', '123', sig())).toMatchObject({ tracks: 95, item: { name: '白昼' } })
  await expect(page('XM')).rejects.toThrow('restricted')
  blocked = false
  const r = await page('XM')
  expect(r).toMatchObject({ more: false, total: 1 })
  expect(publicInfo(r.songs[0])).toMatchObject({
    credits: [{ id: '98', name: '云' }],
    releaseId: '123',
    restricted: false,
    noDownload: false
  })
})
it('咪咕电台优先匹配分类目录，缺项或暂时失败时才读取时序页', async () => {
  const station = { resId: '22063663', txt: '示例电台' }
  const request = vi.fn(async (url: string) => {
    if (url.includes('/category/list/'))
      return Response.json({ code: '000000', data: { category: [station] } })
    return Response.json({
      code: '000000', data: { contents: [{ title: '时序电台', contents: [{ ...station, resId: '123' }] }] }
    })
  })
  vi.stubGlobal('fetch', request)
  expect((await radioInfo('MG', '22063663', sig())).item.name).toBe('示例电台')
  expect(request).toHaveBeenCalledTimes(1)
  expect((await radioInfo('MG', '123', sig())).item.id).toBe('123')
  expect(request).toHaveBeenCalledTimes(3)
  request.mockRejectedValueOnce(new TypeError('fetch failed'))
  expect((await radioInfo('MG', '123', sig())).item.id).toBe('123')
  request.mockResolvedValueOnce(new Response(null, { status: 429 }))
  await expect(radioInfo('MG', '123', sig())).rejects.toThrow('HTTP 429')
  expect(request).toHaveBeenCalledTimes(6)
})

it('respects short MG batches and QQ single mixes', async () => {
  const f = vi.fn(async (input: string) => {
    const u = new URL(input)
    if (u.hostname === 'u.y.qq.com')
      return Response.json({ code: 0, req: { code: 0, data: { tracks: [{ mid: 'abcd', title: '风' }] } } })
    return Response.json({
      code: '000000',
      data: { songItems: [{ copyrightId: '123', songName: '风' }], nextPageNo: 2 }
    })
  })
  vi.stubGlobal('fetch', f)
  expect((await page('MG')).more).toBe(true)
  expect((await page('MG', 2)).more).toBe(false)
  expect(await page('QQ')).toMatchObject({ more: false, total: 1 })
  expect((await page('QQ', 2)).songs).toHaveLength(0)
  expect(f).toHaveBeenCalledTimes(3)
})
it('uses POST for both NC suggestion services and excludes unrelated playlists', async () => {
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    expect(init.method).toBe('POST')
    expect(input).not.toContain('keyword=')
    expect(new URL(input).pathname.startsWith('/weapi/search/suggest/')).toBe(true)
    return Response.json({
      code: 200,
      result: input.endsWith('keyword')
        ? { allMatch: [{ keyword: '海风' }] }
        : { songs: [{ name: '海风' }], artists: [{ name: '小岛' }], playlists: [{ name: '广告' }] }
    })
  })
  expect((await discover('suggest', '海', 1, sig(), 'NC')).notes).toEqual(['海风', '小岛'])
})
it('limits the new KG MP4 endpoint to direct HTTPS requests for video, respecting download flags', async () => {
  const host = 'kgv.stream.tencentmusic.com'
  const u = new URL('https://' + host + '/a/recording.720p001.mp4')
  expect(directVideoHost('KG', u)).toBe(true)
  expect(mediaHost('KG', u)).toBe(false)
  expect(directVideoHost('QQ', u)).toBe(false)
  for (const href of [
    'http://' + host + '/a.mp4',
    'https://' + host + '.invalid/a.mp4',
    'https://user@' + host + '/a.mp4',
    'https://' + host + ':444/a.mp4',
    'https://' + host + '/test.html'
  ])
    expect(directVideoHost('KG', new URL(href))).toBe(false)
  const t = remoteTrack('KG', 'a'.repeat(32), '风', '歌手', 'MV', 45, true)[0]
  let canDownload = 1
  const f = vi.fn(async (input: string, init: RequestInit) => {
    if (new URL(input).hostname === 'm.kugou.com')
      return Response.json({ mvdata: { sq: { canDownload, downurl: u.href.replace('https:', 'http:') } } })
    expect(String(input)).toBe(u.href)
    expect(init).toMatchObject({ redirect: 'error', credentials: 'omit' })
    return new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 1]), {
      headers: { 'Content-Type': 'video/mp4' }
    })
  })
  vi.stubGlobal('fetch', f)
  for (const purpose of ['play', 'download'] as const)
    expect((await stream(t, null, sig(), 720, purpose)).status).toBe(200)
  canDownload = 0
  await expect(stream(t, null, sig(), 720, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(f).toHaveBeenCalledTimes(5)
})
it.each(['ME', 'XM'])('rejects a mismatched %s media ID before opening any track', async (source) => {
  const f = vi.fn(async () =>
    Response.json({
      ret: 200,
      data: { trackId: 321, src: 'https://a.xmcdn.com/audio.mp3' },
      info: { sound: { id: 321, soundurl: '/audio.mp3' } }
    })
  )
  vi.stubGlobal('fetch', f)
  await expect(
    stream(remoteTrack(source, '123', '标题', '主播')[0], null, sig(), 128000)
  ).rejects.toBeInstanceOf(NotAvailable)
  expect(f).toHaveBeenCalledTimes(1)
})
