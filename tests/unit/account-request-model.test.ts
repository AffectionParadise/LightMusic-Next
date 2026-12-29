import { describe, expect, it } from 'vitest'
import type { AccountRequest, SourceAccount } from '../../src/shared/sourceAccounts'
import {
  accountContinuation,
  accountRequestWrites,
  accountSessionIsCurrent,
  accountTaskKind
} from '../../src/renderer/src/features/accounts/accountRequestModel'

const base = { source: 'NC' as const, revision: 4 }
const account = (extra: Partial<SourceAccount> = {}): SourceAccount => ({
  ...base,
  phase: 'active',
  feeds: [],
  likes: true,
  sync: true,
  comments: true,
  editPlaylists: true,
  sessionControls: true,
  ...extra
})

describe('账号请求模型', () => {
  it('区分首屏替换、续页追加和命令任务', () => {
    const feed: AccountRequest = { ...base, op: 'feed', feed: 'likes', page: 1 }
    expect(accountTaskKind(feed, false)).toBe('replace')
    expect(accountTaskKind({ ...feed, page: 2 }, true)).toBe('append')
    expect(accountTaskKind({ ...base, op: 'check' }, false)).toBe('command')
  })

  it('只为续页携带一次性凭据', () => {
    const feed: AccountRequest = { ...base, op: 'feed', feed: 'likes', page: 1 }
    expect(accountContinuation(feed, 1, 'c1')).toBeUndefined()
    expect(accountContinuation({ ...feed, page: 2 }, 2, 'c1')).toBe('c1')
    expect(accountContinuation({ ...base, op: 'check' }, 2, 'c1')).toBeUndefined()
  })

  it('按修订号和活动阶段拒绝旧账号回包', () => {
    expect(accountSessionIsCurrent(account(), base)).toBe(true)
    expect(accountSessionIsCurrent(account({ revision: 3 }), base)).toBe(false)
    expect(accountSessionIsCurrent(account({ phase: 'guest' }), base)).toBe(false)
    expect(accountSessionIsCurrent(undefined, base)).toBe(false)
  })

  it('集中定义会改变远端状态的账号操作', () => {
    expect(accountRequestWrites('logout')).toBe(true)
    expect(accountRequestWrites('sync')).toBe(true)
    expect(accountRequestWrites('feed')).toBe(false)
    expect(accountRequestWrites('link')).toBe(false)
  })
})
