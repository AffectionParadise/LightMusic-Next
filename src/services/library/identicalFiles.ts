import { createHash } from 'node:crypto'
import { open, lstat } from 'node:fs/promises'
import type { Local } from '../../shared/model'

// Sampled fingerprints narrow the work only. A changed, inaccessible or
// ambiguous file is never declared identical based on its name or a sample.
async function digest(t: Local, signal: AbortSignal) {
  const path = t.path!
  const first = await lstat(path)
  if (!first.isFile() || first.size !== t.bytes || first.mtimeMs !== t.modified) return
  const file = await open(path, 'r')
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.ino !== first.ino || stat.dev !== first.dev) return
    const bytes = Buffer.allocUnsafe(256 * 1024)
    const hash = createHash('sha256')
    let offset = 0
    while (offset < first.size) {
      signal.throwIfAborted()
      const { bytesRead } = await file.read(bytes, 0, Math.min(first.size - offset, bytes.length), offset)
      if (!bytesRead) return
      hash.update(bytes.subarray(0, bytesRead))
      offset += bytesRead
    }
    const last = await lstat(path)
    if (
      first.ino !== last.ino ||
      first.dev !== last.dev ||
      first.size !== last.size ||
      first.mtimeMs !== last.mtimeMs ||
      first.ctimeMs !== last.ctimeMs
    )
      return
    return hash.digest('hex')
  } finally {
    await file.close()
  }
}
export async function identicalFiles(rows: Local[], signal: AbortSignal) {
  const buckets = new Map<string, Local[]>()
  let skipped = 0
  for (const t of rows) {
    if (!t.path || t.missing || !t.bytes || !t.fingerprint?.sample) {
      skipped++
      continue
    }
    const key = t.bytes + '-' + t.fingerprint.sample
    const group = buckets.get(key)
    if (group) group.push(t)
    else buckets.set(key, [t])
  }
  const matches = new Map<string, string[]>()
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue
    for (const t of bucket) {
      signal.throwIfAborted()
      const key = await digest(t, signal).catch(() => undefined)
      signal.throwIfAborted()
      if (!key) {
        skipped++
        continue
      }
      const group = matches.get(key)
      if (group) group.push(t.id)
      else matches.set(key, [t.id])
    }
  }
  return { groups: [...matches.values()].filter((ids) => ids.length > 1), skipped }
}
