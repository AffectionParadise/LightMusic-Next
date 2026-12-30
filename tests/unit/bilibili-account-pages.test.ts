import { expect, it, vi } from 'vitest'
import { account } from '../../src/services/sources/bi/account'
import { deferred } from '../helpers/deferred'

const owner = { id: '1', name: '甲' }
const response = (data: unknown) => Response.json({ code: 0, data })
function session() {
  const control = new AbortController()
  const fetch = vi.fn<(url: string) => Promise<Response>>()
  return { client: { signal: control.signal, csrf: async () => '', fetch }, fetch, control }
}
const feeds = ['followingDynamic', 'recentVideos'] as const
function page(feed: typeof feeds[number], n: number) {
  return response(feed === 'followingDynamic'
    ? { items: [{ type_name: '更新', modules: { module_author: { mid: 1 } } }], has_more: true, offset: 'c' + n }
    : { list: [{ title: '播放', bvid: 'BV123' }], cursor: { max: n, business: 'archive', view_at: n } })
}

it.each(feeds)('重开 %s 后迟到的首页不能覆盖后发请求的游标', async feed => {
  const { client, fetch } = session()
  const delayed = deferred<Response>()
  fetch.mockReturnValueOnce(delayed.promise).mockResolvedValueOnce(page(feed, 80)).mockResolvedValueOnce(page(feed, 60))
  const first = account.feed(client, owner, feed, 1)
  expect((await account.feed(client, owner, feed, 1)).more).toBe(true)
  delayed.resolve(page(feed, 90))
  await expect(first).rejects.toThrow('changed')
  await account.feed(client, owner, feed, 2)
  expect(fetch.mock.calls[2][0]).toContain(feed === 'followingDynamic' ? 'offset=c80' : 'max=80&view_at=80')
})

it.each(feeds)('%s 续页出错后保留本页重试资格，换人、取消和跳页不能继续发布', async feed => {
  const { client, fetch, control } = session()
  fetch.mockResolvedValueOnce(page(feed, 80)).mockResolvedValueOnce(response({})).mockResolvedValueOnce(page(feed, 70))
  const load = (n: number) => account.feed(client, owner, feed, n)
  await load(1)
  await expect(load(3)).rejects.toThrow('changed')
  await expect(account.feed(client, { ...owner, id: '2' }, feed, 2)).rejects.toThrow('changed')
  await expect(load(2)).rejects.toThrow('invalid')
  expect((await load(2)).more).toBe(true)
  control.abort()
  await expect(load(3)).rejects.toThrow()
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('动态空页即使提供后续游标也必须终止', async () => {
  const { client, fetch } = session()
  fetch.mockResolvedValueOnce(response({ items: [], offset: 'unused', has_more: true }))
  expect((await account.feed(client, owner, 'followingDynamic', 1)).more).toBe(false)
  await expect(account.feed(client, owner, 'followingDynamic', 2)).rejects.toThrow('changed')
  expect(fetch).toHaveBeenCalledOnce()
})

it('已收藏的收藏夹按远端总数和末页标记判断，不能用本页长度替代总数', async () => {
  const { client, fetch } = session()
  const list = [{ id: 3, title: '收藏', mid: 4 }]
  for (const payload of [
    { list, count: 31 }, { list, count: 31, has_more: false }, { list: [], count: 31 }, { list, has_more: true }
  ]) fetch.mockResolvedValueOnce(response(payload))
  const read = async () => (await account.feed(client, owner, 'collectedPlaylists', 1)).more
  expect(await read()).toBe(true)
  expect(await read()).toBe(false)
  expect(await read()).toBe(false)
  expect(await read()).toBe(true)
})

it('同步音频收藏时只补查询标识缺失或不完整的目录，按首次出现顺序去重', async () => {
  const { client, fetch } = session()
  fetch.mockResolvedValueOnce(response({ data: [
    { id: 1, sids: [11] }, { id: 2, song: 2, sids: [12] }, { id: 3 }
  ] })).mockResolvedValueOnce(response({ id: 2, sids: [12, 11] }))
    .mockResolvedValueOnce(response({ id: 3, sids: [13] }))
  expect(await account.likes!(client, owner)).toEqual(['11', '12', '13'])
  expect(fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('sid'))).toEqual([null, '2', '3'])
})

it('收藏目录按总数继续读取，末页也要核对页码和新增目录', async () => {
  const first = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, sids: [1] }))
  const folders = (curPage: number, id: number) => response({ curPage, totalSize: 51, data: [{ id, sids: [2] }] })
  for (const kind of ['正常', '重复', '过期', '损坏']) {
    const { client, fetch } = session()
    fetch.mockResolvedValueOnce(response({ curPage: 1, totalSize: 51, data: first })).mockResolvedValueOnce(
      kind === '损坏' ? response({ data: [null, { id: 2, sids: [2] }] })
        : folders(kind === '过期' ? 1 : 2, kind === '重复' ? 1 : 51)
    )
    const result = account.likes!(client, owner)
    if (kind === '正常') expect(await result).toEqual(['1', '2'])
    else await expect(result).rejects.toThrow()
    expect(fetch.mock.calls[1][0]).toContain('pn=2&ps=50')
  }
})

it('无效的收藏总数与缺失的成员不能当作完整同步', async () => {
  for (const data of [{ totalSize: -1, data: [] }, { data: [{ id: 4 }] }]) {
    const { client, fetch } = session()
    fetch.mockResolvedValueOnce(response(data)).mockResolvedValueOnce(response({ id: 4, song: 2, sids: [3] }))
    await expect(account.likes!(client, owner)).rejects.toThrow('invalid')
  }
})
