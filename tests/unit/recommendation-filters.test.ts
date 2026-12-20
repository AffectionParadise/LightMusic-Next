import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { kwTagPlaylists } from '../../src/services/catalogue/playlistTags'

const response = (data: unknown) => Response.json({ ret: 200, data })
const sig = () => AbortSignal.timeout(4000)
afterEach(() => vi.unstubAllGlobals())

it('looks up the displayed top-level topic after a long sibling branch, including legacy channel IDs', async () => {
  const child = { id: 5163, displayName: '女频' }
  const metadataValues = Array.from({ length: 1800 }, (_, i) => ({
    id: 10000 + i,
    displayName: i === 0 ? '女频' : '题材' + i
  }))
  const requests: string[] = []
  const fetch = vi.fn(async (raw: string) => {
    const url = new URL(raw)
    if (url.pathname.endsWith('allCategory')) return response({ categories: [{ id: 3, title: '有声书' }] })
    if (url.pathname.endsWith('metadata/info'))
      return response({
        metadata: [{ metadataValues: [{ id: 5162, displayName: '男频', metadataValues }, child] }]
      })
    if (!url.pathname.endsWith('v2/albums')) throw Error('unexpected route')
    requests.push(url.searchParams.get('metadataValues') || '')
    return response({
      pageNum: 1,
      pageSize: 30,
      total: 1,
      albums: [{ albumId: 12, albumTitle: '示例专辑' }]
    })
  })
  vi.stubGlobal('fetch', fetch)
  const list = await discover('xmCategory', '3', 1, sig(), 'XM')
  const options = list.xm!.groups![1].options
  expect(options.filter((o) => o.label === '女频')).toEqual([{ term: '3_5163', label: '女频' }])
  for (const key of ['3_5163', '3_10881_女频']) {
    const r = await discover('xmCategory', key, 1, sig(), 'XM')
    expect(r.xm?.groups?.[1].selected).toBe('3_5163')
    expect(r.items[0].id).toBe('12')
  }
  await expect(discover('xmCategory', '3_999999_不存在', 1, sig(), 'XM')).rejects.toThrow('schema category')
  expect(requests).toEqual(['', '女频', '女频'])
  expect(fetch.mock.calls.filter(([url]) => url.includes('metadata/info'))).toHaveLength(1)
})

it('retains the channel group but never offers the subchannel links', async () => {
  vi.stubGlobal('fetch', async (raw: string) =>
    raw.includes('recommend/line')
      ? response({
          groups: [
            {
              groupId: 22,
              groupName: '小说',
              channels: [{ channelLink: '/category/a3_b10881/', channelName: '女频' }]
            }
          ]
        })
      : response({ pageNum: 1, pageSize: 30, total: 1, albums: [{ albumId: 12, albumTitle: '示例专辑' }] })
  )
  const r = await discover('xmHome', 'channels', 1, sig(), 'XM')
  expect(r.xm?.groups?.map((g) => g.label)).toEqual(['发现', '频道'])
  expect(r.xm?.groups?.[1].selected).toBe('group_22')
})

it('uses the same Kuwo category and cursor if a special collection was retired', async () => {
  const fetch = vi.fn(async (raw: string) => {
    const u = new URL(raw)
    if (u.pathname.endsWith('er.s')) return Response.json({ result: 'error' })
    expect(u.searchParams.get('id')).toBe('241')
    expect(u.searchParams.get('pn')).toBe('2')
    return Response.json({ code: 200, data: { total: 0, pn: 2, data: [] } })
  })
  vi.stubGlobal('fetch', fetch)
  const result = await kwTagPlaylists('241', true, 2, sig())
  expect(result.items).toHaveLength(0)
  expect(fetch).toHaveBeenCalledTimes(2)
})
