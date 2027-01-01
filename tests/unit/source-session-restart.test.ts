import { afterEach, expect, it, vi } from 'vitest'
import { safeStorage } from 'electron'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SourceAccounts } from '../../src/main/integrations/sourceAccounts'
import { SourceSessions } from '../../src/main/integrations/sourceSessions'
import { bindKugou } from '../../src/services/integrations/kgSession'
import { AccountCheckDenied, listener, type ProviderAccount } from '../../src/services/integrations/sourceAccount'

vi.mock('electron', () => ({
  safeStorage: {
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptStringAsync: vi.fn()
  }
}))

const services: SourceAccounts[] = []
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
afterEach(() => {
  for (const service of services.splice(0)) service.dispose()
})

function fixture() {
  const self = vi.fn<ProviderAccount['self']>().mockResolvedValue({ id: '7', name: 'Verified' })
  const provider: ProviderAccount = {
    feeds: [],
    self,
    renew: async () => {},
    logout: async () => {},
    feed: async () => ({ items: [], more: false })
  }
  const vault = {
    has: vi.fn(() => true),
    save: vi.fn(async () => {}),
    restore: vi.fn(async () => '7'),
    forget: vi.fn(() => {})
  }
  const open = vi.fn((_source: string, _onClose: (reason?: 'verify') => void) => {
    const abort = new AbortController()
    return {
      client: { signal: abort.signal, fetch: vi.fn(), csrf: async () => '' },
      finish: vi.fn(),
      dispose: () => abort.abort()
    }
  })
  const manager = new SourceAccounts({
    provider: (s) => (s === 'NC' ? provider : undefined),
    installed: () => true,
    local: () => [],
    accept: async () => {},
    open,
    vault
  })
  services.push(manager)
  const send = (op: string, revision: number) => manager.handle({ op, revision, source: 'NC' })
  const status = async () =>
    (await manager.handle({ op: 'status' })).accounts.find((a) => a.source === 'NC')!
  const start = () => {
    manager.restore()
    return manager.startupCheck('NC')
  }
  return { manager, self, vault, open, send, status, start }
}

it('checks an official sign-in once after the window closes during a pending poll', async () => {
  const { open, send, self, status, vault } = fixture()
  const first = deferred<undefined>()
  self.mockReturnValueOnce(first.promise)
  await send('login', 0)
  const poll = send('check', 1)
  open.mock.calls[0][1]('verify')
  expect(self).toHaveBeenCalledTimes(1)
  first.resolve(undefined)
  await poll
  await vi.waitFor(async () => expect((await status()).phase).toBe('active'))
  expect(self).toHaveBeenCalledTimes(2)
  expect(vault.save).toHaveBeenCalledTimes(1)
})

it('disposes an unverified website and ignores late checks on explicit cancellation', async () => {
  const { open, send, self, status, vault } = fixture()
  self.mockRejectedValueOnce(Error('expired'))
  await send('login', 0)
  open.mock.calls[0][1]('verify')
  await vi.waitFor(async () => expect((await status()).phase).toBe('guest'))
  const second = deferred<{ id: string; name: string }>()
  self.mockReturnValueOnce(second.promise)
  await send('login', (await status()).revision)
  const close = open.mock.calls[1][1]
  close('verify')
  close()
  second.resolve({ id: '7', name: 'Late' })
  await Promise.resolve()
  expect((await status()).phase).toBe('guest')
  expect(vault.save).not.toHaveBeenCalled()
  expect(listener('NC')).toBeUndefined()
})

it('checks saved identity before publishing it and leaves other sources independent', async () => {
  const { manager, open, self, vault, start, status } = fixture()
  const verification = deferred<{ id: string; name: string }>()
  self.mockReturnValueOnce(verification.promise)
  const ready = start()
  manager.restore()
  expect(open).toHaveBeenCalledExactlyOnceWith('NC', expect.any(Function), 'restore')
  expect(ready).toBeInstanceOf(Promise)
  expect(manager.startupCheck('QQ')).toBeUndefined()
  expect(await status()).toMatchObject({ phase: 'pending', restoring: true, name: undefined })
  expect(listener('NC')).toBeUndefined()
  verification.resolve({ id: '7', name: 'Renamed' })
  await ready
  expect((await status()).name).toBe('Renamed')
  expect(listener('NC')?.user.id).toBe('7')
  manager.dispose()
  expect(listener('NC')).toBeUndefined()
  expect(vault.forget).not.toHaveBeenCalled()
})

it('keeps the record on a temporary outage and lets the next check recover without a QR', async () => {
  const { status, self, vault, start, send } = fixture()
  self.mockRejectedValueOnce(Error('network'))
  await start()
  const row = await status()
  expect(row.retryAt).toBeGreaterThan(Date.now())
  expect(row.phase).toBe('pending')
  expect(vault.forget).not.toHaveBeenCalled()
  expect(listener('NC')).toBeUndefined()
  await send('check', row.revision)
  expect(await status()).toMatchObject({ phase: 'active', retryAt: undefined })
  expect(vault.restore).toHaveBeenCalledTimes(1)
})

it.each(['expired', 'guest', 'different'])('discards a saved identity on %s', async (reason) => {
  const { status, self, vault, start } = fixture()
  if (reason === 'expired') self.mockRejectedValueOnce(Error('expired'))
  else self.mockResolvedValueOnce(reason === 'guest' ? undefined : { id: '8', name: 'Someone else' })
  await start()
  expect((await status()).phase).toBe('expired')
  expect(vault.forget).toHaveBeenCalledExactlyOnceWith('NC')
  expect(vault.save).not.toHaveBeenCalled()
  expect(listener('NC')).toBeUndefined()
})

it.each(['unavailable', 'expired'])('pauses repeated verification refusals (%s) without publishing or losing the saved session', async (code) => {
  const { status, start, self, send, vault } = fixture()
  self.mockRejectedValueOnce(new AccountCheckDenied(code)).mockRejectedValueOnce(new AccountCheckDenied(code))
  await start()
  expect((await status()).retryAt).toBeGreaterThan(Date.now())
  expect((await status()).restoreBlocked).toBeUndefined()
  await send('check', 1)
  expect(await status()).toMatchObject({ phase: 'pending', restoring: true, restoreBlocked: true })
  expect(listener('NC')).toBeUndefined()
  expect(vault.forget).not.toHaveBeenCalled()
  expect(vault.save).not.toHaveBeenCalled()
  await send('check', 1)
  expect(await status()).toMatchObject({ phase: 'active', restoring: false })
  expect((await status()).restoreBlocked).toBeUndefined()
  expect(listener('NC')?.user.id).toBe('7')
})

it('cancels an in-flight restore on sign-out and ignores the late result', async () => {
  const { status, self, vault, start, send } = fixture()
  const pending = deferred<string>()
  vault.restore.mockReturnValueOnce(pending.promise)
  const ready = start()
  await send('disconnect', 1)
  pending.resolve('7')
  await ready
  expect((await status()).phase).toBe('guest')
  expect(self).not.toHaveBeenCalled()
  expect(vault.forget).toHaveBeenCalledExactlyOnceWith('NC')
  expect(listener('NC')).toBeUndefined()
})

it('does not persist a pending login and reports an unavailable vault without losing the active account', async () => {
  const { status, vault, send } = fixture()
  await send('login', 0)
  expect(vault.save).not.toHaveBeenCalled()
  vault.save.mockRejectedValueOnce(Error('vault'))
  await send('check', 1)
  expect(await status()).toMatchObject({ phase: 'active', temporary: true })
  await send('renew', 2)
  expect(await status()).toMatchObject({ phase: 'active', temporary: false })
  await send('logout', 2)
  expect(vault.forget).toHaveBeenCalledExactlyOnceWith('NC')
  expect((await status()).phase).toBe('guest')
})

it.each(['logout', 'disconnect', 'expire', 'quit'])('仅本次登录不覆盖或删除其他已保存身份，退出途径 %s', async end => {
  const { manager, send, self, vault, status, open } = fixture()
  await manager.handle({ op: 'login', revision: 0, source: 'NC', sessionOnly: true })
  await send('check', 1)
  expect(await status()).toMatchObject({ phase: 'active', sessionOnly: true })
  await send('renew', 2)
  await send('check', 2)
  if (end === 'expire') {
    self.mockResolvedValueOnce(undefined)
    await send('check', 2)
  } else if (end === 'quit') manager.dispose()
  else await send(end, 2)
  expect(open.mock.results[0].value.client.signal.aborted).toBe(true)
  expect(vault.save).not.toHaveBeenCalled()
  expect(vault.forget).not.toHaveBeenCalled()
  await expect(manager.handle({ op:'check', revision: 2, source: 'NC', sessionOnly:true })).rejects.toThrow('Invalid')
})

it('密钥库不可用时强制临时登录，恢复可用后重验仍不会落盘', async () => {
  const { send, vault, status } = fixture()
  const available = vi.fn(async () => false)
  Object.assign(vault, { available })
  expect((await status()).canPersist).toBe(false)
  await send('login', 0)
  available.mockResolvedValue(true)
  await send('check', 1)
  await send('renew', 2)
  expect(await status()).toMatchObject({ phase: 'active', sessionOnly: true })
  expect(vault.save).not.toHaveBeenCalled()
})

it('keeps a locked record private and allows the user to remove it without decryption', async () => {
  const { status, vault, self, start, send } = fixture()
  vault.restore.mockRejectedValueOnce(Error('vault'))
  await start()
  expect((await status()).phase).toBe('pending')
  expect(self).not.toHaveBeenCalled()
  expect(vault.forget).not.toHaveBeenCalled()
  await send('disconnect', 1)
  expect(vault.forget).toHaveBeenCalledExactlyOnceWith('NC')
  expect(listener('NC')).toBeUndefined()
})

it('does not recreate the record when encryption finishes after disconnect', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-session-save-'))
  const session = fixture().open('NC', () => {})
  const vault = new SourceSessions(dir)
  const encrypt = deferred<Buffer>()
  const started = deferred<void>()
  vi.mocked(safeStorage.encryptStringAsync).mockImplementationOnce(() => {
    started.resolve()
    return encrypt.promise
  })
  try {
    bindKugou(session.client, { mid: 'a'.repeat(32), userid: '7', name: 'test', token: 'fixture' })
    const saving = vault.save('KG', session, '7')
    await started.promise
    vault.forget('KG')
    session.dispose()
    encrypt.resolve(Buffer.from('mock ciphertext'))
    await expect(saving).rejects.toMatchObject({ name: 'AbortError' })
    expect(await readdir(dir)).toEqual([])
  } finally {
    session.dispose()
    await rm(dir, { recursive: true, force: true })
  }
})
