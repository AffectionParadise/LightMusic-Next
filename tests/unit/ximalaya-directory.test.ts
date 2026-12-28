import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'

const signal = () => new AbortController().signal
const album = { id: 9, title: '节目', anchor: { anchorNickName: '作者' }, trackCount: 11 }
const host = {
  uid: 25,
  anchorNickName: '听众',
  personalSignature: '介绍',
  followerCount: 6,
  followingCount: 4
}
afterEach(() => vi.unstubAllGlobals())

it.each([
  ['userRadiosId', 'pub', 'albumList', album],
  ['userSubscriptionsId', 'sub', 'albumsInfo', album],
  ['userFansId', 'fans', 'fansPageInfo', host],
  ['userFollowsId', 'following', 'followingsPageInfo', host]
] as const)('喜马拉雅 %s 保留各自的请求路径、实体字段和可访问页上限', async (kind, path, key, item) => {
  const fetch = vi.fn(async (_url: string) =>
    Response.json({
      ret: 200,
      data: { uid: 17, page: 2, pageSize: 30, totalCount: 123, maxCount: 60, [key]: [item] }
    })
  )
  vi.stubGlobal('fetch', fetch)
  const result = await discover(kind, '17', 2, signal(), 'XM')
  expect(fetch).toHaveBeenCalledTimes(1)
  const url = new URL(fetch.mock.calls[0][0])
  expect(url.pathname).toBe('/revision/user/' + path)
  expect(Object.fromEntries(url.searchParams)).toEqual({
    uid: '17',
    page: '2',
    pageSize: '30',
    keyWord: ''
  })
  expect(result).toMatchObject({ total: 123, more: false })
  expect(result.items).toMatchObject([
    item === album
      ? { source: 'XM', kind: 'radio', id: '9', name: '节目', by: '作者', trackCount: 11 }
      : {
          source: 'XM',
          kind: 'user',
          id: '25',
          name: '听众',
          by: '介绍',
          userStats: { fans: 6, following: 4 }
        }
  ])
})

it('喜马拉雅目录拒绝附带历史数据的错误、私密订阅及串页响应', async () => {
  const reply = (ret: number, data = {}) => Response.json({ ret, data: { albumsInfo: [album], ...data } })
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply(403))
    .mockResolvedValueOnce(reply(200, { privateSub: true }))
    .mockResolvedValueOnce(reply(200, { riskLevel: 1 }))
    .mockResolvedValueOnce(reply(200, { uid: 18 }))
    .mockResolvedValueOnce(reply(200, { page: 2 }))
  vi.stubGlobal('fetch', fetch)
  for (const reason of ['restricted', 'restricted', 'restricted', 'schema page', 'schema page'])
    await expect(discover('userSubscriptionsId', '17', 1, signal(), 'XM')).rejects.toThrow(reason)
  await expect(discover('userFansId', '17&uid=18', 1, signal(), 'XM')).rejects.toThrow('id')
  expect(fetch).toHaveBeenCalledTimes(5)
})

it('喜马拉雅无总数时按原始行数翻页，重复项不截断后页，空结果停止', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: { albumList: [album, album], pageSize: 2 } }))
    .mockResolvedValueOnce(Response.json({ data: { albumList: [], totalCount: 100 } }))
  vi.stubGlobal('fetch', fetch)
  const first = await discover('userRadiosId', '17', 1, signal(), 'XM')
  expect(first.items).toHaveLength(1)
  expect(first.more).toBe(true)
  expect(await discover('userRadiosId', '17', 2, signal(), 'XM')).toMatchObject({ items: [], more: false })
})
