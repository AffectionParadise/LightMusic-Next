import { expect, it, vi } from 'vitest'
import { account } from '../../src/services/sources/nc/account'
import { deferred } from '../helpers/deferred'

const user = { id: '1', name: '甲' }
function fixture() {
  const control = new AbortController()
  const fetch = vi.fn<() => Promise<Response>>()
  const client = { signal: control.signal, csrf: async () => '', fetch }
  return { control, fetch, client }
}
function page(time: number, more = true) {
  const comments = [{ content: '条目', time, user: { userId: '1' } }]
  return Response.json({ code: 200, data: { comments, time, more } })
}

it.each(['receivedComments', 'myComments'] as const)('重开 %s 后旧的首页不能改写新游标', async feed => {
  const { client, fetch } = fixture()
  const first = deferred<Response>()
  const started = deferred<void>()
  fetch.mockImplementationOnce(() => { started.resolve(); return first.promise })
    .mockResolvedValueOnce(page(800)).mockResolvedValueOnce(page(700))
  const old = account.feed(client, user, feed, 1)
  await started.promise
  expect((await account.feed(client, user, feed, 1)).more).toBe(true)
  first.resolve(page(100))
  await expect(old).rejects.toThrow('changed')
  expect((await account.feed(client, user, feed, 2)).more).toBe(true)
})

it('重查第二页变为末页后，第三页的旧游标失效', async () => {
  const { client, fetch } = fixture()
  fetch.mockResolvedValueOnce(page(800)).mockResolvedValueOnce(page(700))
    .mockResolvedValueOnce(page(600, false)).mockResolvedValueOnce(page(500))
  const load = (n: number) => account.feed(client, user, 'myComments', n)
  await load(1)
  await load(2)
  expect((await load(2)).more).toBe(false)
  await expect(load(3)).rejects.toThrow('changed')
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('同一信号下不能继承另一个用户的评论游标', async () => {
  const { client, fetch } = fixture()
  fetch.mockResolvedValueOnce(page(800)).mockResolvedValueOnce(page(700))
  await account.feed(client, user, 'receivedComments', 1)
  await expect(account.feed(client, { ...user, id: '2' }, 'receivedComments', 2)).rejects.toThrow('changed')
  expect(fetch).toHaveBeenCalledOnce()
})

it('无效续页可重试，信号取消后不能发布迟到的结果', async () => {
  const { client, control, fetch } = fixture()
  fetch.mockResolvedValueOnce(page(800)).mockResolvedValueOnce(Response.json({ code: 200, data: {} }))
    .mockResolvedValueOnce(page(600)).mockImplementationOnce(async () => {
      control.abort()
      return page(300)
    })
  const load = (n: number) => account.feed(client, user, 'receivedComments', n)
  await load(1)
  await expect(load(2)).rejects.toThrow('invalid')
  expect((await load(2)).more).toBe(true)
  await expect(load(3)).rejects.toThrow()
})
