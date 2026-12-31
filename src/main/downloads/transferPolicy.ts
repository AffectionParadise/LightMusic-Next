import { setTimeout as delay } from 'node:timers/promises'
import { statfs } from 'node:fs/promises'

// 每个播放器共用一个预算。等待中检查设置与取消状态，主动等待和网络停滞分开计时。
export class Bandwidth {
  private tokens = 0
  private last = performance.now()
  constructor(private limit: () => number) {}
  async take(bytes: number, signal: AbortSignal, alive = () => {}) {
    while (bytes > 0) {
      signal.throwIfAborted()
      const rate = this.limit() * 1024
      if (!rate) return
      const now = performance.now()
      this.tokens = Math.min(rate / 4, this.tokens + ((now - this.last) * rate) / 1000)
      this.last = now
      const use = Math.min(bytes, this.tokens)
      bytes -= use
      this.tokens -= use
      if (bytes > 0) {
        alive()
        await delay(Math.min(200, Math.max(8, Math.ceil((bytes * 1000) / rate))), undefined, { signal })
      }
    }
  }
}
export async function freeSpace(folder: string) {
  const fs = await statfs(folder).catch(() => undefined)
  return fs && fs.blocks > 0 ? fs.bavail * fs.bsize : undefined
}
export async function reserveSpace(folder: string, bytes: number, minimum: number) {
  // 尚无预留和文件长度时无需查询卷容量，获得响应长度后仍按实际字节检查。
  if (bytes === 0 && minimum === 0) return
  const free = await freeSpace(folder)
  if (free !== undefined && free < bytes + minimum * 1048576)
    throw Object.assign(Error('space'), { code: 'ENOSPC' })
}
