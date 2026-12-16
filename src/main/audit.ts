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
        Object.assign(t, fileInfo(t.path, info))
        t.missing = false
      } catch {
        bad.push(t.path)
        t.missing = true
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
  return bad.sort()
}
