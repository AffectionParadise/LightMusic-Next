import { expect, it, vi } from 'vitest'
import type { AccountResult, SourceAccount } from '../../src/shared/sourceAccounts'
import { accountPageResult, readAccountPage, recoverAccountPage } from '../../src/renderer/src/features/accounts/accountReplies'
import { accountTrackCommands } from '../../src/renderer/src/features/accounts/accountTrackCommands'
import { appendPage } from '../../src/renderer/src/features/accounts/pages'
import { deferred } from '../helpers/deferred'

const base = { source: 'NC', revision: 8 } as const
const account: SourceAccount = {
  ...base, phase: 'active', feeds: ['likes'], comments: true, likes: true, sync: true,
  editPlaylists: true, sessionControls: true
}
const query = { ...base, op: 'feed', feed: 'likes', page: 1 } as const
const first = { key: 'a', identity: 'same', kind: 'song', title: '甲' } as const
const page = { items: [first], more: true }
const result: AccountResult = { accounts: [account], page, continuation: 'next' }
const data = appendPage(undefined, page, 1, 'likes')
const listing = { data, route: { ...query, variant: 'recent' } }

it('只给同栏目紧邻的有效续页提交下一次凭据，空末页停止', () => {
  const q = { ...query, page: 2 }
  const next = { ...result, page: { items: [{ ...first, key: 'b', identity: 'second' }], more: true } }
  expect(accountPageResult(q, next, listing)).toMatchObject({
    continuation: 'next', route: { variant: 'recent', page: 2 }, data: { items: [{ key: 'a' }, { key: 'b' }] }
  })
  expect(accountPageResult(q, { ...next, page: { items: [], more: false } }, listing)?.continuation).toBeUndefined()
  expect(accountPageResult(q, result, listing)?.continuation).toBeUndefined()
  expect(accountPageResult({ ...q, page: 4 }, next, listing)).toBeUndefined()
  expect(accountPageResult({ ...q, feed: 'playlist', list: 'changed' }, next, listing)).toBeUndefined()
  expect(accountPageResult(q, { ...next, error: 'changed' }, listing)).toBeUndefined()
  expect(accountPageResult(q, { ...next, accounts: [{ ...account, revision: 9 }] }, listing)).toBeUndefined()
})

it('同步后读回失败、换号或关闭时放弃页面，不重发写操作', async () => {
  let current = true
  const late = deferred<AccountResult>()
  const send = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({ ...result, accounts: [] })
    .mockResolvedValueOnce({ ...result, error: 'changed' }).mockReturnValueOnce(late.promise)
  const reader = { current: () => current, send }
  for (let i = 0; i < 3; i++) expect(await readAccountPage(reader, query)).toBeUndefined()
  const waiting = readAccountPage(reader, query)
  current = false
  late.resolve(result)
  expect(await waiting).toBeUndefined()
  expect(await readAccountPage(reader, query)).toBeUndefined()
  expect(send).toHaveBeenCalledTimes(4)
  expect(send.mock.calls.every(([q]) => q.op === 'feed')).toBe(true)
})

it('完整页核对一致才替换键，换页或账号切换不会发布旧列表', async () => {
  const follow = { ...base, op: 'like', key: 'a', value: true } as const
  const send = vi.fn().mockResolvedValueOnce({ ...result, page: { ...page, items: [{ ...first, key: 'new' }] } })
    .mockResolvedValueOnce({ ...result, page: { ...page, items: [] } })
  const reader = { current: () => true, send }
  const recovered = await recoverAccountPage(reader, base, follow, listing)
  expect(recovered?.data?.items[0].key).toBe('new')
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ variant: 'recent' }))
  const child = { ...query, feed: 'playlist', list: 'a' } as const
  expect(await recoverAccountPage(reader, base, child, {}, listing)).toEqual({ parent: true, data: undefined })
  expect(await recoverAccountPage(reader, base, follow, {})).toBeUndefined()
  expect(send).toHaveBeenCalledTimes(2)
})

it('视频和音频按出现位置分流，批量跳过受限行，访问忙时不准备曲目', () => {
  const run = vi.fn()
  const show = vi.fn()
  const items = [first, { ...first, key: 'b' }, { ...first, video: true, key: 'c' }]
  const options = { base, run, show, en: false, busy: false, songs: items }
  const commands = accountTrackCommands(options)
  commands.playFrom(items[1])
  expect(run).toHaveBeenCalledWith({ ...base, op: 'play', key: 'b', keys: ['a', 'b'] })
  commands.act('append', [first, { ...first, key: 'x', unavailable: true }])
  expect(run).toHaveBeenCalledWith({ ...base, op: 'tracks', action: 'append', keys: ['a'] })
  commands.act('append', [])
  commands.playFrom({ ...first, key: 'removed' })
  const busy = accountTrackCommands({ ...options, busy: true })
  busy.playFrom(first)
  busy.prepare([{ ...first, media: { id: 'a', format: 'NC' } }], vi.fn())
  expect(run).toHaveBeenCalledTimes(2)
  expect(show).toHaveBeenCalledOnce()
})
