import { it, expect, afterEach, vi } from 'vitest'
import { search } from '../../src/services/online'
import { discover } from '../../src/services/catalogue/discover'
import { sourcesFor } from '../../src/shared/catalogue'
import { appendPage } from '../../src/core/appendPage'

const signal = () => AbortSignal.timeout(2000)
afterEach(() => vi.unstubAllGlobals())
it('uses all Java Kuwo ranking flags, a zero-based page, correct source IDs and artist links', async () => {
  const query = '周杰伦 & 方文山'
  const fetcher = vi.fn(async (url: string) => {
    const u = new URL(url)
    if (u.origin + u.pathname === 'https://wapi.kuwo.cn/api/www/album/albumInfo')
      return Response.json({
        code: 200,
        data: { albumid: '42', pn: 1, pic: 'https://img4.kuwo.cn/star/albumcover/500/42.jpg' }
      })
    expect(u.origin + u.pathname).toBe('https://search.kuwo.cn/r.s')
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client: 'kt',
      all: '周杰伦 & 方文山',
      pn: '1',
      rn: '30',
      uid: '794762570',
      ver: 'kwplayer_ar_9.2.2.1',
      vipver: '1',
      show_copyright_off: '1',
      newver: '1',
      ft: 'music',
      cluster: '0',
      strategy: '2012',
      encoding: 'utf8',
      rformat: 'json',
      vermerge: '1',
      mobi: '1',
      issubtitle: '1'
    })
    return Response.json({
      abslist: [
        {
          DC_TARGETID: '118990',
          MUSICRID: 'MUSIC_11',
          SONGNAME: '发如雪',
          ARTIST: '周杰伦',
          ARTISTID: '336',
          ALBUMID: '42',
          DURATION: '301'
        }
      ]
    })
  })
  vi.stubGlobal('fetch', fetcher)
  const items = await search(query, 'KW', 2, signal())
  expect(items[0]).toMatchObject({
    title: '发如雪',
    remote: { id: '118990', credits: [{ id: '336', name: '周杰伦' }], releaseId: '42' }
  })
  expect(fetcher).toHaveBeenCalledTimes(2)
  const lookup = new URL(fetcher.mock.calls[1][0])
  expect(Object.fromEntries(lookup.searchParams)).toMatchObject({ albumId: '42', pn: '1', rn: '1' })
  expect(items[0].remote?.albumThumbUrl).toBe('https://img4.kuwo.cn/star/albumcover/500/42.jpg')
})
it('interleaves successful song sources in Java order independently of failed requests', async () => {
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.hostname === 'interface.music.163.com')
      return Response.json({
        code: 200,
        result: {
          songs: [1, 2].map((id) => ({
            id,
            name: 'NC' + id,
            ar: [{ name: '歌手' }],
            al: { picUrl: 'https://p1.music.126.net/cover.jpg' },
            dt: 100000
          }))
        }
      })
    if (u.hostname === 'search.kuwo.cn')
      return Response.json({
        abslist: [1, 2, 3].map((id) => ({ DC_TARGETID: id, SONGNAME: 'KW' + id, ARTIST: '歌手' }))
      })
    return new Response(null, { status: 503 })
  })
  const items = await search('歌手', 'ALL', 1, signal())
  expect(items.map((t) => t.title)).toEqual(['NC1', 'KW1', 'NC2', 'KW2', 'KW3'])
})
it('exposes the four Java lyric engines and the three program engines', () => {
  expect(sourcesFor('lyricSearch').sort()).toEqual(['KG', 'MG', 'NC', 'QQ'])
  expect(sourcesFor('programSearch')).toEqual(['NC', 'XM', 'ME', 'QQ'])
  expect(sourcesFor('artist')).toEqual(['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'ME', 'DB', 'QS'])
  expect(sourcesFor('mv')).toEqual(['NC', 'KG', 'QQ', 'KW', 'MG', 'HK', 'BI', 'YY'])
})
it('uses the PC search type and grouping for every QQ category', async () => {
  const queries: number[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const req = JSON.parse(String(init.body)).req
    expect(input).toMatch(/musics\.fcg\?sign=zzc/)
    expect(req).toMatchObject({
      method: 'DoSearchForQQMusicDesktop',
      param: { query: '样例', page_num: 3, num_per_page: 30, grp: 1 }
    })
    queries.push(req.param.search_type)
    return Response.json({ code: 0, req: { code: 0, data: { meta: { sum: 0 } } } })
  })
  for (const k of ['artist', 'album', 'playlist', 'mv', 'lyricSearch', 'user'] as const)
    await discover(k, '样例', 3, signal(), 'QQ')
  expect(queries).toEqual([1, 2, 3, 4, 7, 8])
})
it('does not merge a repeated page or overwrite prior rows', () => {
  const previous = [{ id: '1' }, { id: '2' }],
    key = (item: { id: string }) => item.id
  expect(appendPage(previous, [{ id: '1' }, { id: '2' }], key)).toBe(previous)
  const result = appendPage(previous, [{ id: '2' }, { id: '3' }], key)
  expect(result[0]).toBe(previous[0])
  expect(result.map(key)).toEqual(['1', '2', '3'])
})
