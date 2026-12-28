import { afterEach, expect, it, vi } from 'vitest'
import { clearPlaylistTags, playlistTags } from '../../src/services/catalogue/playlistTags'
import { otherTag } from '../../src/services/catalogue/taggedOther'
import { browse } from '../../src/services/sources/me/browse'

const signal = new AbortController().signal
const ctx = { source: 'ME', kind: 'hotRadio', term: '', page: 2, signal } as const
const album = { id: 9, title: '收藏夹', username: '作者', cover_image: 'covers/9.jpg' }
const drama = { id: 18, name: '剧集', type_name: '广播剧', cover: 'dramacovers/18.jpg' }

afterEach(() => {
  vi.unstubAllGlobals()
  clearPlaylistTags()
})

it('猫耳主页、歌单标签和推荐标签按相同的字段构建歌单，保留各自排序', async () => {
  const orders: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    if (url.pathname === '/malbum/recommand') return Response.json({ info: { tags: [[17, '中文']] } })
    if (url.pathname === '/site/homepage') return Response.json({ info: { albums: [album] } })
    orders.push(url.search)
    return Response.json({ albums: [album] })
  })
  const home = await browse({ ...ctx, kind: 'recommended' })
  expect(home.items).toMatchObject([
    {
      source: 'ME',
      kind: 'playlist',
      id: '9',
      name: '收藏夹',
      by: '作者',
      image: 'https://static.missevan.com/covers/9.jpg'
    }
  ])
  expect((await playlistTags('ME', 'byTag', '中文', 2, signal)).items).toEqual(home.items)
  for (const key of ['NEW_PLAYLIST_ME', 'CAT_PLAYLIST_ME'])
    expect((await otherTag(ctx, key, '17')).items).toEqual(home.items)
  expect(orders).toEqual([1, 1, 0].map((order) => `?order=${order}&tid=17&p=2&pagesize=30`))
})

it('猫耳推荐标签拒绝明确受限但夹带结果的响应', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ success: false, albums: [album], info: { Datas: [drama] } })
  )
  for (const key of ['NEW_PLAYLIST_ME', 'CAT_PLAYLIST_ME', 'CAT_RADIO_ME'])
    await expect(otherTag(ctx, key, '17')).rejects.toThrow('restricted')
})

it('猫耳广播剧分类与热榜使用相同的翻页元数据并拒绝串页', async () => {
  let page: number = ctx.page
  vi.stubGlobal('fetch', async () =>
    Response.json({
      info: { Datas: [drama], pagination: { p: page, count: 31, maxpage: 2 } }
    })
  )
  const hot = await browse(ctx)
  expect(hot).toMatchObject({ items: [{ id: '18', name: '剧集', by: '广播剧' }], total: 31, more: false })
  expect(await otherTag(ctx, 'CAT_RADIO_ME', '1 2 3')).toEqual(hot)
  page = 1
  await expect(otherTag(ctx, 'CAT_RADIO_ME', '1 2 3')).rejects.toThrow('schema page')
})
