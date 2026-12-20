import { fingerprint } from '../services/library/fileMatch'
import { fileInfo } from '../core/fileInfo'
import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import type { Local } from '../shared/model'
export async function audit(items: Local[]) {
  const bad: string[] = []
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const t = items[cursor++]
      if (!t.path) continue
      try {
        const info = await stat(t.path)
        if (!info.isFile()) throw Error()
        await access(t.path, constants.R_OK)
        if (
          !t.remote &&
          t.format !== 'M3U8' &&
          (!t.fingerprint || t.modified !== info.mtimeMs || t.bytes !== info.size)
        )
          t.fingerprint = await fingerprint(t.path).catch(() => undefined)
        Object.assign(t, fileInfo(t.path, info))
        t.missing = false
        delete t.unavailable
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        t.unavailable = code==='ENOENT'?'missing':code==='EPERM'||code==='EACCES'?'denied':
          code==='ENODEV'||code==='ENETUNREACH'||code==='EIO'?'offline':'other'
        bad.push(t.path)
        t.missing = true
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
  return bad.sort()
}
