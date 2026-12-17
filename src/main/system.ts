import { ProxyAgent, setGlobalDispatcher, getGlobalDispatcher } from 'undici'
import { validProxy } from '../shared/keys'
import { opendir, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { unlinkSync, readdirSync, lstatSync } from 'node:fs'
const direct = getGlobalDispatcher()
let current: ProxyAgent | undefined
export function proxy(url: string) {
  if (!validProxy(url)) return
  const old = current
  current = url ? new ProxyAgent(url) : undefined
  setGlobalDispatcher(current || direct)
  void old?.close().catch(() => {})
}
// Do not follow links or count user files outside the app's managed cache.
export async function cacheUsage(dir: string) {
  const sizes = { pcm: 0, images: 0, other: 0, streams: 0 }
  for await (const entry of await opendir(dir)) {
    if (!entry.isFile()) continue
    const file = await lstat(join(dir, entry.name)).catch(() => undefined)
    if (!file?.isFile() || file.nlink !== 1) continue
    const key = /^stream-[a-f0-9-]{36}\.tmp$/.test(entry.name)
      ? 'streams'
      : /^[a-f0-9]{64}\.wav$/.test(entry.name)
        ? 'pcm'
        : /\.(jpe?g|webp|png|gif|avif)$/i.test(entry.name)
          ? 'images'
          : 'other'
    sizes[key] += file.size
  }
  return sizes
}
export function trimCache(dir: string, mib: number, keep = '', clearIfOver = false) {
  const files = readdirSync(dir)
    .filter((f) => /^[0-9a-f]{64}\.wav$/.test(f) && f !== keep + '.wav')
    .flatMap((name) => {
      try {
        const path = join(dir, name),
          info = lstatSync(path)
        return info.isFile() && info.nlink === 1 ? [{ path, size: info.size, time: info.mtimeMs }] : []
      } catch {
        return []
      }
    })
    .sort((a, b) => a.time - b.time)
  let bytes = files.reduce((sum, f) => sum + f.size, 0),
    freed = 0
  const limit = mib * 1048576
  const target = clearIfOver && bytes > limit ? 0 : limit
  for (const f of files) {
    if (bytes <= target) break
    try {
      unlinkSync(f.path)
      bytes -= f.size
      freed += f.size
    } catch {
      /* active or read-only */
    }
  }
  return freed
}
