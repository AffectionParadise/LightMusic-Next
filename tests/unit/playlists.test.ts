import { it, expect, vi, afterEach } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { sourcesFor, pageable } from '../../src/shared/catalogue'
const sig = () => AbortSignal.timeout(5000)
afterEach(() => vi.unstubAllGlobals())
it('merges names across sources while preserving each tag ID, provider and zero-based QQ pages', async () => {
  const req = vi.fn(async (input: string) => {
    const u = new URL(input)
    if (u.hostname === 'u.y.qq.com') {
      const { method, param } = JSON.parse(u.searchParams.get('data')!).req
      if (method === 'get_all_categories')
        return Response.json({
          code: 0,
          req: { code: 0, data: { v_group: [{ v_item: [{ id: 75, name: '夜晚' }] }] } }
        })
      expect(param).toMatchObject({ titleid: 75, category_id: 75, page: 1, use_page: 1 })
      return Response.json({
        code: 0,
        req: { code: 0, data: { content: { v_item: [{ basic: { tid: '123', title: 'QQ分类' } }] } } }
      })
    }
    if (u.hostname === 'music.163.com') return Response.json({ code: 200, sub: [{ name: '清晨' }] })
    if (u.hostname === 'www.missevan.com') return Response.json({ info: { 场景: [[5, '清晨']] } })
    if (u.hostname === 'mobiles.kugou.com') {
      if (u.pathname.endsWith('/list'))
        return Response.json({ status: 1, data: { info: [{ children: [{ name: '夜晚', id: 31 }] }] } })
      expect(u.searchParams.get('tagid')).toBe('31')
      expect(u.searchParams.get('page')).toBe('2')
      return Response.json({ status: 1, data: { info: [{ specialid: '123', specialname: '酷狗分类' }] } })
    }
    if (u.pathname.endsWith('getTagList'))
      return Response.json({ data: [{ data: [{ name: '夜晚', id: 12, digest: '43' }] }] })
    expect(u.searchParams.get('id')).toBe('12')
    return Response.json([{ list: Array.from({ length: 33 }, (_, i) => ({ name: '酷我' + i, id: i })) }])
  })
  vi.stubGlobal('fetch', req)
  expect(sourcesFor('tags')).toEqual(['NC', 'KG', 'QQ', 'KW', 'ME'])
  expect((await discover('tags', '', 1, sig(), 'ALL')).notes).toEqual(['清晨', '夜晚'])
  const res = await discover('byTag', '夜晚', 2, sig(), 'ALL')
  expect(res.failed).toEqual([])
  expect(res.items.map((x) => x.name)).toEqual(['酷狗分类', 'QQ分类', '酷我30', '酷我31', '酷我32'])
  expect(res.items.map((x) => x.source)).toEqual(['KG', 'QQ', 'KW', 'KW', 'KW'])
  const last = req.mock.calls.length
  expect((await discover('byTag', '夜晚?param=1', 1, sig(), 'KW')).items).toHaveLength(0)
  expect(req.mock.calls.length).toBe(last)
})
it('paginates the original Migu album slots, excluding editorial links and limiting work to the requested page', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({
      code: '000000',
      data: {
        columnInfo: {
          contents: Array.from({ length: 32 }, (_, i) => ({
            relationType: i === 30 ? 4006 : 4003,
            objectInfo: { albumId: i, title: '新碟' + i }
          }))
        }
      }
    })
  )
  expect(pageable('MG', 'newAlbum')).toBe(true)
  expect((await discover('newAlbum', '', 2, sig(), 'MG')).items.map((t) => t.id)).toEqual(['31'])
})
it('reads Bilibili weekly and overall playlist rankings with the correct identifier', async () => {
  vi.stubGlobal('fetch', async (u: string) =>
    Response.json({
      code: 0,
      data: { data: [{ menuId: 45, statistic: { sid: 37 }, title: new URL(u).pathname.split('/').at(-1) }] }
    })
  )
  expect((await discover('allPlaylists', '', 1, sig(), 'BI')).items[0]).toMatchObject({
    name: 'list-rank',
    id: '37'
  })
  expect((await discover('hot', '', 1, sig(), 'BI')).items[0]).toMatchObject({ name: 'rank', id: '45' })
})
it('uses the two read-only QS POST directories and keeps song wrapper IDs exact', async () => {
  const entity = { playlist: { id: '7060812597884869927', title: '清晨' } }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    if (path.endsWith('/detail')) {
      expect(init.method).toBeUndefined()
      expect(new URL(url).search).toBe('?playlist_id=7060812597884869927')
      return new Response(
        '{"media_resources":[{"entity":{"track_wrapper":{"track":{"id":7060812597884869927,"name":"清晨","duration":95000}}}}]}'
      )
    }
    expect(init.method).toBe('POST')
    expect(init.body).toBeUndefined()
    return Response.json(
      path.endsWith('/mix') ? { inner_block: [{ resources: [{ entity }] }] } : { items: [{ entity }] }
    )
  })
  for (const kind of ['recommended', 'hot'] as const) {
    const page = await discover(kind, '', 1, sig(), 'QS')
    const t = page.items[0]
    expect(t.name).toBe('清晨')
    const songs = await discover('playlistId', t.id, 1, sig(), 'QS')
    expect(songs.songs[0]).toMatchObject({ duration: 95, remote: { id: '7060812597884869927' } })
  }
})
it('uses typed QS suggestions only for an empty first page, with an explicit badge', async () => {
  const req = vi.fn(async (url: string) =>
    url.includes('/sug?')
      ? Response.json({
          sugs: [
            { content_type: 'track', entity: { track: { name: '忽略' } } },
            { content_type: 'artist', suggestion: '歌手', entity: { artist: { id: 35 } } }
          ]
        })
      : new Response('')
  )
  vi.stubGlobal('fetch', req)
  expect((await discover('artist', '歌手', 1, sig(), 'QS')).items).toMatchObject([
    { id: '35', name: '歌手', suggestion: true }
  ])
  expect((await discover('artist', '歌手', 2, sig(), 'QS')).items).toEqual([])
  expect(req).toHaveBeenCalledTimes(3)
})
it('queries QS artist albums with a zero-based row offset', async () => {
  const req = vi.fn(async (_url: string) => Response.json({ albums: [{ id: 35, name: '专辑' }] }))
  vi.stubGlobal('fetch', req)
  expect((await discover('artistAlbumsId', '100', 2, sig(), 'QS')).items[0].name).toBe('专辑')
  expect(req.mock.calls[0][0]).toContain('artists/100/albums?cursor=30&count=30')
})
