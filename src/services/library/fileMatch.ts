import { createHash } from 'node:crypto'
import { open } from 'node:fs/promises'
import type { Local } from '../../shared/model'

// One open handle binds all three reads to the same file. This is a candidate
// fingerprint only. The application always shows both paths for confirmation.
export async function fingerprint(path: string, header?: Buffer) {
  const file = await open(path, 'r')
  try {
    const st = await file.stat({ bigint: true })
    const size = Number(st.size)
    if (!st.isFile() || !Number.isSafeInteger(size) || size <= 0) return
    const width = Math.min(16384, size)
    const hash = createHash('sha256').update(String(size))
    const buf = Buffer.alloc(width)
    for (const pos of new Set([0, Math.floor((size - width) / 2), size - width])) {
      const { bytesRead } = await file.read(buf, 0, width, pos)
      if (bytesRead !== width) return
      if (pos === 0 && header) buf.copy(header)
      hash.update(buf)
    }
    const check = await file.stat({ bigint: true })
    if (check.mtimeNs !== st.mtimeNs || check.size !== st.size) return
    const volume = st.ino
      ? createHash('sha256')
          .update(String(st.dev) + '/' + String(st.ino))
          .digest('hex')
      : undefined
    return { sample: hash.digest('hex'), volume }
  } finally {
    await file.close()
  }
}
export function relocationCandidates(old: Local[], files: Local[]) {
  const group = (items: Local[]) => {
    const groups = new Map<string, Local[]>()
    for (const item of items) {
      const key = item.fingerprint?.sample
      if (!key || item.remote || !item.path || item.format === 'M3U8') continue
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(item)
    }
    return groups
  }
  const missing = group(old.filter((t) => t.missing))
  const candidates = group(files.filter((t) => !t.missing))
  const pairs: { from: Local; to: Local }[] = []
  for (const [key, items] of missing) {
    const matches = candidates.get(key)
    if (items.length !== 1 || matches?.length !== 1) continue
    const [from] = items,
      [to] = matches
    const sameFile = from.fingerprint?.volume && from.fingerprint.volume === to.fingerprint?.volume
    if (
      from.id !== to.id &&
      from.bytes === to.bytes &&
      from.format === to.format &&
      (sameFile || from.filename?.toLowerCase() === to.filename?.toLowerCase())
    )
      pairs.push({ from, to })
  }
  return pairs
}
