import { describe, it, expect, vi, afterEach } from 'vitest'
import type { AccountRequest, AccountResult, SourceAccount } from '../../src/shared/sourceAccounts'
const account: SourceAccount = {
  source: 'NC',
  phase: 'active',
  revision: 2,
  feeds: ['daily', 'fm'],
  likes: true,
  sync: true,
  comments: true,
  editPlaylists: true,
  sessionControls: true
}
const feed = { source: 'NC', revision: 2, op: 'feed', feed: 'daily', page: 1 } as const
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})
async function fixture() {
  const queue: ((v: AccountResult) => void)[] = []
  const sourceAccount = vi.fn(
    (_q: AccountRequest) => new Promise<AccountResult>((resolve) => queue.push(resolve))
  )
  vi.stubGlobal('window', { light: { sourceAccount } })
  const { requestAccount, currentSession } =
    await import('../../src/renderer/src/features/accounts/session')
  return { queue, requestAccount, sourceAccount, currentSession }
}
describe('private request scheduling', () => {
  it('coalesces the same page and skips an obsolete queued read', async () => {
    const { queue, requestAccount, sourceAccount } = await fixture()
    const one = requestAccount(feed),
      two = requestAccount({ ...feed }),
      stale = requestAccount({ ...feed, feed: 'fm' }, () => false)
    const last = requestAccount({ ...feed, page: 2 })
    expect(sourceAccount).toHaveBeenCalledTimes(1)
    queue.shift()!({ accounts: [account] })
    await Promise.all([one, two])
    expect((await stale).error).toBe('changed')
    await vi.waitFor(() => expect(sourceAccount).toHaveBeenCalledTimes(2))
    expect(sourceAccount.mock.calls[1][0]).toMatchObject({ page: 2 })
    queue.shift()!({ accounts: [account] })
    await last
  })
  it('does not wait to disconnect or restore an old session from a late feed', async () => {
    const { queue, requestAccount, currentSession } = await fixture()
    const old = requestAccount(feed)
    const exit = requestAccount({ source: 'NC', revision: 2, op: 'disconnect' })
    queue.pop()!({ accounts: [{ ...account, revision: 3, phase: 'guest' }] })
    await exit
    queue.pop()!({ accounts: [account], page: { items: [], more: true } })
    const result = await old
    expect(result.error).toBe('changed')
    expect(result.page).toBeUndefined()
    expect(currentSession(account)).toBe(false)
  })
  it('does not let a stale summary replace a newer identity or verification time', async () => {
    const { queue, requestAccount } = await fixture()
    const old = requestAccount({ op: 'status' })
    const fresh = requestAccount(feed)
    queue.pop()!({ accounts: [{ ...account, checked: 10, name: 'new' }] })
    await fresh
    queue.pop()!({ accounts: [{ ...account, checked: 5, name: 'old' }] })
    expect((await old).accounts[0].name).toBe('new')
  })
})
