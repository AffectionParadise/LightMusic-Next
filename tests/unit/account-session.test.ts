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
  it('uses the new revision for cancellation and keeps a QR delivered after a slow-request snapshot', async () => {
    vi.useFakeTimers()
    try {
      const { queue, requestAccount, sourceAccount } = await fixture()
      const creating = { ...account, phase: 'pending' as const, issuingQr: true }
      const request = requestAccount({ op: 'login', source: 'NC', revision: 1 })
      await vi.advanceTimersByTimeAsync(300)
      expect(sourceAccount).toHaveBeenLastCalledWith({ op: 'status' })
      queue.pop()!({ accounts: [creating] })
      await vi.advanceTimersByTimeAsync(0)
      const delayed = requestAccount({ op: 'status' })
      queue.shift()!({ accounts: [{ ...creating, issuingQr: false }], qr: 'image' })
      expect((await request).accounts[0]).toMatchObject({ issuingQr: false, login: { qr: 'image' } })
      queue.shift()!({ accounts: [creating] })
      expect((await delayed).accounts[0]).toMatchObject({ issuingQr: false, login: { qr: 'image' } })
      expect(sourceAccount).toHaveBeenCalledTimes(3)
    } finally {
      vi.useRealTimers()
    }
  })
  it('does not restore a consumed code or lose a slow poll behind a newer local status request', async () => {
    vi.useFakeTimers()
    try {
      const { queue, requestAccount, sourceAccount } = await fixture()
      const pending = { ...account, phase: 'pending' as const }
      const login = requestAccount({ op: 'login', source: 'NC', revision: 1 })
      queue.shift()!({ accounts: [pending], qr: 'one-time' })
      await login
      const poll = requestAccount({ op: 'check', source: 'NC', revision: 2 })
      await vi.advanceTimersByTimeAsync(300)
      expect(sourceAccount).toHaveBeenLastCalledWith({ op: 'status' })
      queue.pop()!({ accounts: [pending] })
      await vi.advanceTimersByTimeAsync(0)
      queue.shift()!({ accounts: [{ ...pending, confirmedQr: true }], error: 'pending' })
      const confirmed = await poll
      expect(confirmed.accounts[0]).toMatchObject({ confirmedQr: true, phase: 'pending' })
      expect(JSON.stringify(confirmed)).not.toContain('one-time')
      const stale = requestAccount({ op: 'status' })
      queue.shift()!({ accounts: [pending] })
      expect((await stale).accounts[0]).toMatchObject({ confirmedQr: true })
      expect(sourceAccount).toHaveBeenCalledTimes(4)
    } finally {
      vi.useRealTimers()
    }
  })
  it('refreshes immediately, forgets the previous scan and ignores out-of-order checks', async () => {
    const { queue, requestAccount, sourceAccount } = await fixture()
    const pending = { ...account, phase: 'pending' as const }
    const login = requestAccount({ op: 'login', source: 'NC', revision: 1 })
    queue.shift()!({ accounts: [pending], qr: 'first' })
    await login
    const old = requestAccount({ op: 'check', source: 'NC', revision: 2 })
    const refresh = requestAccount({ op: 'refreshQr', source: 'NC', revision: 2 })
    expect(sourceAccount).toHaveBeenCalledTimes(3)
    queue.pop()!({ accounts: [{ ...pending, revision: 3 }], qr: 'second' })
    expect((await refresh).accounts[0]).toMatchObject({ login: { qr: 'second', scanned: undefined } })
    queue.pop()!({ accounts: [pending], scanned: true, error: 'pending' })
    expect((await old).accounts[0]).toMatchObject({ revision: 3, login: { qr: 'second', scanned: undefined } })
    const check = requestAccount({ op: 'status' })
    queue.shift()!({ accounts: [{ ...pending, phase: 'expired', revision: 4 }] })
    const result = await check
    expect(result.accounts[0]).toMatchObject({ login: { expired: true } })
    expect(JSON.stringify(result)).not.toContain('second')
  })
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
