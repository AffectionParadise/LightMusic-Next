import { afterEach, expect, it, vi } from 'vitest'
import { searchPage as radio } from '../../src/services/sources/fa/search'
import { searchPage as albums } from '../../src/services/sources/lz/search'
import { browse } from '../../src/services/sources/lz/browse'
import { searchPage as migu } from '../../src/services/sources/mg/search'
import { videoPage } from '../../src/services/sources/hk/search'

afterEach(() => vi.unstubAllGlobals())
const signal = () => AbortSignal.timeout(5000)

it('filters radio entries before paging and includes inline tracks only once', async () => {
  const html =
    '<div id="aplayer1" data-songs="1" data-_nonce="test"></div>' +
    '<audio src="https://www.chatcyf.com/music/test.mp3" title="雨声"></audio>'.repeat(2)
  const songs = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, title: '目录' + i, author: '作者' }))
  vi.stubGlobal('fetch', async (url: string) =>
    url.endsWith('/radio/') ? new Response(html) : Response.json({ msg: { songs } })
  )
  expect((await radio('FA', 1, signal())).songs).toHaveLength(30)
  const last = await radio('', 2, signal())
  expect(last.songs.map((x) => x.title)).toEqual(['雨声'])
  expect(last.more).toBe(false)
  expect((await radio('发姐 雨声', 1, signal())).songs).toEqual(last.songs)
  expect((await radio('目录２９', 1, signal())).songs.map((x) => x.title)).toEqual(['目录29'])
  expect((await radio('雨声', 2, signal())).songs).toEqual([])
  expect((await radio('没有此项', 1, signal())).songs).toEqual([])
})

it('matches later album pages in both entry points, preserves order and stops at the last match', async () => {
  const last = { slug: 'live', title: 'Live 2026', artist: '李志' }
  const first = Array.from({ length: 30 }, (_, i) => ({
    slug: 'album-' + i,
    title: '现场' + i,
    artist: '李志'
  }))
  const read = vi.fn(async (raw: string) => {
    const u = new URL(raw)
    expect([...u.searchParams.keys()]).toEqual(['per_page', 'page'])
    const page = Number(u.searchParams.get('page'))
    return Response.json({ page, pages: 2, items: page === 1 ? first : [last] })
  })
  vi.stubGlobal('fetch', read)
  expect((await albums('LZ', 1, signal())).songs).toHaveLength(30)
  expect(read).toHaveBeenCalledTimes(1)
  const term = '李志 ＬＩＶＥ'
  const row = await albums(term, 1, signal())
  expect(row.songs.map((t) => t.remote?.id)).toEqual(['live'])
  expect(row.more).toBe(false)
  const page = await browse({ kind: 'album', source: 'LZ', term, page: 1, signal: signal() })
  expect(page.items.map((t) => t.id)).toEqual(['live'])
  expect((await albums('李志', 2, signal())).songs.map((t) => t.title)).toEqual(['Live 2026'])
  expect((await albums('环境音', 1, signal())).songs).toEqual([])
})

it('rejects inconsistent directory pagination and stops on cancellation', async () => {
  const read = vi.fn(async () =>
    Response.json({ page: 1, pages: 2, items: [{ slug: 'one', title: 'first' }] })
  )
  vi.stubGlobal('fetch', read)
  await expect(albums('second', 1, signal())).rejects.toThrow('schema')
  expect(read).toHaveBeenCalledTimes(2)
  await expect(albums('second', 1, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
  expect(read).toHaveBeenCalledTimes(2)
})

it('uses only a preset Haokan topic after an unavailable index, retaining exact local matches', async () => {
  const feeds: string[] = []
  vi.stubGlobal('fetch', async (raw: string) => {
    const u = new URL(raw)
    if (u.pathname.includes('ui-search')) return Response.json({ data: { anti: true } })
    if (u.hostname === 'www.baidu.com') return new Response('captcha')
    if (u.pathname.includes('toplist')) return Response.json({ apiData: { response: { video: [] } } })
    feeds.push(u.search)
    const row = { id: '234', title: '猫咪 天台', source_name: '作者', duration: '01:26' }
    const earlier = Array.from({ length: 30 }, (_, i) => ({ id: String(100 + i), title: '猫咪' }))
    return Response.json({ data: { response: { videos: [...earlier, row, row] } } })
  })
  const r = await videoPage('猫咪 天台', 1, signal())
  expect(r.songs.map((x) => x.remote?.id)).toEqual(['234'])
  expect(r.songs[0].remote?.catalogueMatch).toBe(true)
  expect(r.songs[0].duration).toBe(86)
  expect(r.songs[0].remote?.duration).toBe(86)
  expect(feeds).toEqual(['?tab=chongwu_new&act=pcFeed&pd=pc&num=40'])
  await expect(videoPage('美食 无命中', 1, signal())).rejects.toThrow('restricted')
  expect(feeds[1]).toContain('tab=meishi_new')
  expect(feeds).toHaveLength(3)
})

it('rejects a generic Migu chart only when the entire cached page misses the query', async () => {
  const query = '雨声'
  const fallback = {
    songName: '其他内容',
    copyrightId: 'ex1',
    highlightStr: [query],
    img1: 'https://cdnmusic.migu.cn/test.jpg'
  }
  const read = async (row: object, extra: object = {}) => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        songResultData: {
          isFromCache: '1',
          correct: [],
          totalCount: 2,
          resultList: [[fallback], [{ ...fallback, copyrightId: 'ex2', ...row }]],
          ...extra
        }
      })
    )
    return migu(query, 1, signal())
  }
  expect(await read({})).toMatchObject({ songs: [], more: false })
  for (const match of [
    { songName: '雨声实录' },
    { translateName: '雨声' },
    { singer: '雨声' },
    { songPinyin: '雨声' },
    { highlightStr: undefined }
  ]) {
    expect((await read(match)).songs).toHaveLength(2)
  }
  expect((await read({}, { isFromCache: '0' })).songs).toHaveLength(2)
  expect((await read({}, { correct: ['同音词'] })).songs).toHaveLength(2)
})
