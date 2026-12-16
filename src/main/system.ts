import { ProxyAgent, setGlobalDispatcher, getGlobalDispatcher } from 'undici'
import { validProxy } from '../shared/keys'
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
export function trimCache(dir: string, mib: number, keep = '') {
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
  for (const f of files) {
    if (bytes <= mib * 1048576) break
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
