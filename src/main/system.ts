import { ProxyAgent, setGlobalDispatcher, getGlobalDispatcher } from 'undici'
import { validProxy } from '../shared/keys'
import { inspectMedia } from './preferences/storage'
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
  const { pcm, images, other, streams } = await inspectMedia(dir)
  return { pcm: pcm.bytes, images: images.bytes, other: other.bytes, streams: streams.bytes }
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
