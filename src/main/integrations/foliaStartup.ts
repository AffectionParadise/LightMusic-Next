import { safeStorage } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { lstat, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { requireVault } from '../vault'

// A separate, encrypted receipt lets startup skip even opening the key store
// by default. Replacing the saved connection invalidates its receipt.
const receipt = (blob: Buffer) => 'folia-themes-v1:' + createHash('sha256').update(blob).digest('hex')

export class FoliaStartup {
  constructor(private file: string) {}
  get enabled() { return existsSync(this.file) }
  async revoke() {
    if (this.enabled) await unlink(this.file)
  }
  async grant(blob: Buffer, signal: AbortSignal) {
    await requireVault()
    const encrypted = await safeStorage.encryptStringAsync(receipt(blob))
    const tmp = this.file + '.' + randomUUID()
    try {
      await writeFile(tmp, encrypted, { mode: 0o600, flag: 'wx' })
      signal.throwIfAborted()
      await rename(tmp, this.file)
    } finally {
      await unlink(tmp).catch(() => {})
    }
  }
  async check(blob: Buffer) {
    await requireVault()
    const info = await lstat(this.file)
    if (!info.isFile() || info.size > 32768) throw Error('vault')
    const { result } = await safeStorage.decryptStringAsync(await readFile(this.file))
    if (result !== receipt(blob)) throw Error('auth')
  }
}
