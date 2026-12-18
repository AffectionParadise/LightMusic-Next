import { afterEach, expect, it, vi } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import { discover } from '../../src/services/catalogue/discover'
import { entityPage } from '../../src/services/catalogue/otherCatalogue'
import { dbPage } from '../../src/services/sources/db/search'
import { searchPage } from '../../src/services/sources/xm/search'
import type { Entity } from '../../src/shared/model'
import { lookup } from '../../src/services/search/lookup'

const signal = () => new AbortController().signal
afterEach(() => {
  vi.unstubAllGlobals()
})
const status = (n: number) => new Response(null, { status: n })
const xm = {
  id: 42,
  uid: 72,
  nickname: '作者',
  album_id: 18,
  title: '一',
  album_title: '专辑',
  duration: 60,
  cover_path: 'https://imagev2.xmcdn.com/img.jpg',
  count_play: 892,
  is_paid: true
}
const doc = (cat: number, id: number) =>
  `<div class="result"><h3><a onclick="moreurl(this,{sid: ${id}, qcat: '${cat}'})">例${id}</a></h3><div class="info">介绍</div></div>`

it('only accepts a short query and a known site for manual browser searches', () => {
  const cmd = { type: 'searchWebsite', source: 'HK', term: '歌&曲' }
  expect(commandSchema.parse(cmd)).toEqual(cmd)
  for (const patch of [
    { source: 'DB' },
    { term: ' ' },
    { term: 'a'.repeat(201) },
    { url: 'https://example.com' }
  ])
    expect(commandSchema.safeParse({ ...cmd, ...patch }).success).toBe(false)
})

it.each(['programSearch', 'radio', 'user'] as const)(
  'maps the public XM %s page with distinct resource IDs',
  async (kind) => {
    vi.stubGlobal('fetch', async (input: string) => {
      const url = new URL(input)
      if (url.hostname === 'www.ximalaya.com') return Response.json({ ret: 200, data: { riskLevel: 5 } })
      expect(url.hostname).toBe('search.ximalaya.com')
      expect(url.searchParams.get('kw')).toBe('歌 & +')
      expect(url.searchParams.get('page')).toBe('2')
      expect(url.searchParams.get('core')).toBe(
        kind === 'programSearch' ? 'track' : kind === 'radio' ? 'album' : 'user'
      )
      return Response.json({ response: { start: 30, numFound: 31, docs: [xm] } })
    })
    const r = await discover(kind, '歌 & +', 2, signal(), 'XM')
    expect(r.more).toBe(false)
    if (kind === 'programSearch') {
      expect(r.songs[0].remote).toMatchObject({
        id: '42',
        releaseId: 18,
        credits: [{ id: 72, name: '作者' }],
        playCount: 892
      })
      expect(r.songs[0].remote).not.toHaveProperty('isPaid')
      expect(r.songs[0].album).toBe('专辑')
    } else expect(r.items[0].id).toBe(kind === 'user' ? '72' : '42')
  }
)
it('rejects repeated index pages and never retries a successful empty search', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: { track: { docs: [] } } }))
    .mockResolvedValueOnce(Response.json({ data: { riskLevel: 5 } }))
    .mockResolvedValueOnce(Response.json({ response: { start: 0, docs: [xm] } }))
  vi.stubGlobal('fetch', read)
  expect((await searchPage('track', 'x', 1, signal())).docs).toEqual([])
  await expect(searchPage('track', 'x', 2, signal())).rejects.toThrow('schema page')
  expect(read).toHaveBeenCalledTimes(3)
})
it('keeps only indexed episodes of the same public XM album and host', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('getTracksList')) return Response.json({ ret: 407 })
    if (url.includes('.xml')) return status(404)
    if (url.includes('simple?'))
      return Response.json({
        ret: 200,
        data: {
          albumId: 18,
          albumPageMainInfo: {
            anchorUid: 72,
            albumTitle: '专辑',
            isPublic: true,
            isPaid: false
          }
        }
      })
    return Response.json({
      response: { start: 0, docs: [xm, { ...xm, id: 43, uid: 99 }, { ...xm, id: 44, album_id: 22 }] }
    })
  })
  const r = await discover('radioId', '18', 1, signal(), 'XM')
  expect(r.songs.map((t) => t.remote?.id)).toEqual(['42'])
  expect(r.songs[0].remote?.catalogueMatch).toBe(true)
  expect(r.more).toBe(false)
})
it.each(['album', 'radio', 'user'] as const)(
  'does not repeat a DB %s public page during lazy loading',
  async (kind) => {
    const read = vi.fn(async (url: string) => {
      if (url.includes('/j/search')) return status(403)
      const cat = Number(new URL(url).searchParams.get('cat'))
      return new Response('<div class="search-result">' + doc(cat, 11) + doc(999, 22) + '</div>')
    })
    vi.stubGlobal('fetch', read)
    const req = { kind, term: '歌', source: 'DB', page: 1 }
    const publish = { item: (r: Entity) => r, songs: () => [] }
    const a = await lookup(req, signal(), publish, () => {})
    expect(a.ended).toEqual(['DB'])
    expect(a.items.map((i) => i.id).sort()).toEqual(
      kind === 'radio' ? ['11', 'book_11', 'game_11'] : ['11']
    )
    if (kind === 'user') expect(a.items[0].by).toBe('介绍')
    if (kind === 'album') expect(entityPage(a.items[0])).toBe('https://music.douban.com/subject/11')
    if (kind === 'radio') expect(a.items.map(entityPage)).toContain('https://book.douban.com/subject/11/')
    read.mockClear()
    expect((await lookup({ ...req, ended: a.ended, page: 2 }, signal(), publish, () => {})).items).toEqual(
      []
    )
    expect(read).not.toHaveBeenCalled()
  }
)
it('preserves the native DB offset and does not replace a failed continuation with HTML', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ items: Array.from({ length: 20 }, (_, i) => doc(1003, i + 1)) }))
    .mockResolvedValueOnce(status(403))
  vi.stubGlobal('fetch', read)
  expect((await dbPage(1003, 'x', 1, signal())).more).toBe(true)
  await expect(dbPage(1003, 'x', 2, signal())).rejects.toThrow('403')
  expect(read.mock.calls[1][0]).toContain('start=20')
  expect(read).toHaveBeenCalledTimes(2)
})
it('never reports a login page as an empty DB result or retries after abort', async () => {
  const cancel = new AbortController()
  const read = vi
    .fn()
    .mockResolvedValueOnce(status(403))
    .mockResolvedValueOnce(new Response('login'))
    .mockImplementationOnce(() => {
      cancel.abort()
      return status(403)
    })
  vi.stubGlobal('fetch', read)
  await expect(dbPage(1005, 'x', 1, signal())).rejects.toThrow('restricted')
  await expect(dbPage(1005, 'x', 1, cancel.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(read).toHaveBeenCalledTimes(3)
})
it('only accepts canonical, unique Haokan videos from the index, not ads, other sites or a challenge', async () => {
  const card = (host: string) => `<!-- https://${host}/v?pd=x&vid=18000000000000000001 -->
    <div class="video_list"><a class="video-title">视频 <em>曲名</em></a><span class="video_play_timer">03:36</span></div>`
  const read = vi.fn(async (url: string) =>
    url.includes('ui-search')
      ? Response.json({ data: { anti: true } })
      : new Response(card('haokan.baidu.com.example') + card('haokan.baidu.com').repeat(2))
  )
  vi.stubGlobal('fetch', read)
  const r = await discover('mv', '歌曲', 1, signal(), 'HK')
  expect(r.songs).toHaveLength(1)
  expect(r.songs[0]).toMatchObject({
    title: '视频 曲名',
    duration: 216,
    remote: { id: '18000000000000000001', catalogueMatch: true }
  })
  expect(r.more).toBe(false)
  read
    .mockResolvedValueOnce(Response.json({ data: { anti: true } }))
    .mockResolvedValueOnce(new Response('captcha'))
  await expect(discover('mv', '歌曲', 1, signal(), 'HK')).rejects.toThrow('restricted')
})
it('requires a matching Haokan author ID and keeps name searches separate', async () => {
  vi.stubGlobal('fetch', async (url: string) =>
    url.includes('/author/')
      ? new Response('{"author_info":{"id":"12345678901","name":"测试"}}')
      : Response.json({ data: { anti: true } })
  )
  const go = (q: string) => discover('user', q, 1, signal(), 'HK')
  expect((await go('https://haokan.baidu.com/author/12345678901')).items[0].name).toBe('测试')
  await expect(go('id:12345678902')).rejects.toThrow('schema id')
  await expect(go('12345678901')).rejects.toThrow('restricted')
  await expect(go('名字')).rejects.toThrow('restricted')
})
it('uses YY sortId across pages without losing digits', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(new Response('{"data":[{"id":1,"title":"A","sortId":18000000000000000001}]}'))
    .mockResolvedValueOnce(Response.json({ data: [{ id: 2, title: 'B' }] }))
  vi.stubGlobal('fetch', read)
  const r = await discover('mv', '测试游标', 2, signal(), 'YY')
  expect(r.songs[0].title).toBe('B')
  expect(JSON.parse(read.mock.calls[1][1].body).sinceId).toBe('18000000000000000001')
})
