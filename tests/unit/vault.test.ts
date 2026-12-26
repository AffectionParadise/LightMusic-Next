import { afterEach, expect, it, vi } from 'vitest'
import { safeStorage } from 'electron'
import { requireVault } from '../../src/main/vault'

vi.mock('electron', () => ({
  safeStorage: {
    isAsyncEncryptionAvailable: vi.fn(async () => true),
    getSelectedStorageBackend: vi.fn()
  }
}))

const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
afterEach(() => {
  Object.defineProperty(process, 'platform', platform)
  vi.clearAllMocks()
})

it('rejects unavailable encryption before querying a backend', async () => {
  vi.mocked(safeStorage.isAsyncEncryptionAvailable).mockResolvedValueOnce(false)
  await expect(requireVault()).rejects.toThrow('vault')
  expect(safeStorage.getSelectedStorageBackend).not.toHaveBeenCalled()
})

it.each(['basic_text', 'unknown'] as const)('rejects the Linux %s backend', async (backend) => {
  Object.defineProperty(process, 'platform', { value: 'linux' })
  vi.mocked(safeStorage.getSelectedStorageBackend).mockReturnValueOnce(backend)
  await expect(requireVault()).rejects.toThrow('vault')
})

it('accepts a keyring and only asks for a backend on Linux', async () => {
  Object.defineProperty(process, 'platform', { value: 'linux' })
  vi.mocked(safeStorage.getSelectedStorageBackend).mockReturnValueOnce('gnome_libsecret')
  await expect(requireVault()).resolves.toBeUndefined()
  Object.defineProperty(process, 'platform', { value: 'win32' })
  await expect(requireVault()).resolves.toBeUndefined()
  expect(safeStorage.getSelectedStorageBackend).toHaveBeenCalledTimes(1)
})
