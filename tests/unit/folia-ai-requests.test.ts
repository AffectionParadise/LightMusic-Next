import { expect, it, vi } from 'vitest'
import { foliaAiRequests, readFoliaAiStatus } from '../../src/renderer/src/features/lyrics/foliaAiRequests'
import { deferred } from '../helpers/deferred'

function status(requests: number) {
  return JSON.stringify({
    endpoint: '', model: '', provider: 'openai', enabled: false, hasKey: false, revision: 0,
    usage: { day: '', requests, promptTokens: 0, completionTokens: 0 }
  })
}

function fixture() {
  const send = vi.fn<Parameters<typeof foliaAiRequests>[0]>()
  const usage = vi.fn()
  const release = vi.fn()
  return { owner: foliaAiRequests(send, usage), send, usage, release }
}

it('读取初始状态时已编辑连接，迟到的服务地址不能覆盖新密钥对应的草稿', async () => {
  const { owner, send } = fixture()
  const delayed = deferred<string>()
  send.mockReturnValueOnce(delayed.promise).mockResolvedValueOnce(status(3))
  const saved = vi.fn()
  const populate = vi.fn()
  const close = owner.open(saved, populate)
  owner.edit()
  delayed.resolve(status(2))
  await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce())
  expect(saved.mock.calls[0][0].usage.requests).toBe(2)
  expect(populate).not.toHaveBeenCalled()
  close()
  owner.open(saved, populate)
  await vi.waitFor(() => expect(populate).toHaveBeenCalledOnce())
  expect(populate.mock.calls[0][0].usage.requests).toBe(3)
})

it('取消操作的状态请求最后到达时，即使新任务已空闲也不回填旧用量', async () => {
  const { owner, send, usage, release } = fixture()
  const old = deferred<string>()
  send.mockResolvedValueOnce('').mockReturnValueOnce(old.promise).mockResolvedValueOnce(status(2))
  expect(owner.begin('old', true)).toBe(true)
  expect(owner.cancel('old')).toBe(true)
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2))
  expect(owner.begin('new', true)).toBe(true)
  expect(owner.begin('duplicate', true)).toBe(false)
  expect(owner.cancel('old')).toBe(false)
  await owner.finish('new', release)
  old.resolve(status(1))
  await new Promise(resolve => setImmediate(resolve))
  expect(usage).toHaveBeenCalledOnce()
  expect(usage).toHaveBeenCalledWith(expect.objectContaining({ requests: 2 }))
  expect(release).toHaveBeenCalledOnce()
})

it('卸载时只取消联网任务，迟到的初始状态与结束状态均不发布', async () => {
  for (const network of [true, false]) {
    const { owner, send, usage, release } = fixture()
    const delayed = deferred<string>()
    const initial = vi.fn()
    send.mockReturnValue(delayed.promise)
    const close = owner.open(initial)
    owner.begin('one', network)
    const pending = owner.finish('one', release)
    close()
    delayed.resolve(status(1))
    await pending
    expect(send.mock.calls.filter(([c]) => c.type === 'foliaAiCancel')).toHaveLength(network ? 1 : 0)
    expect(initial).not.toHaveBeenCalled()
    expect(usage).not.toHaveBeenCalled()
    expect(release).not.toHaveBeenCalled()
  }
})

it('用量查询失败仍交还面板，拒绝缺字段、错误类型和负数', async () => {
  const { owner, send, release, usage } = fixture()
  send.mockRejectedValueOnce(Error('offline'))
  owner.begin('save', false)
  await owner.finish('save', release)
  expect(release).toHaveBeenCalledOnce()
  expect(usage).not.toHaveBeenCalled()
  expect(owner.begin('again', true)).toBe(true)
  for (const value of ['', '{}', 'null', status(-1), status(1.2)]) expect(readFoliaAiStatus(value)).toBeUndefined()
  expect(readFoliaAiStatus(status(0))?.usage.requests).toBe(0)
})
