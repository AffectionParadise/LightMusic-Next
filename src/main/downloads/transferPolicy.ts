import { setTimeout as delay } from 'node:timers/promises'
import { statfs } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Job } from '../../shared/model'
import { audioLevels, deliveredLevel } from '../../shared/quality'

// One budget per player, not per connection. Check settings and cancellation
// while waiting, and count intentional waiting separately from network stalls.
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
  const free = await freeSpace(folder)
  if (free !== undefined && free < bytes + minimum * 1048576)
    throw Object.assign(Error('space'), { code: 'ENOSPC' })
}
export async function checksum(path: string, signal?: AbortSignal) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path, { signal })) hash.update(chunk)
  return hash.digest('hex')
}
export async function readFormat(j: Job, file: string) {
  if (j.kind === 'lyrics') return
  try {
    const { parseFile } = await import('music-metadata')
    const { format: f } = await parseFile(file, { skipCovers: true })
    j.codec = f.codec || f.container
    j.sampleRate = f.sampleRate
    j.bitDepth = f.bitsPerSample
    j.channels = f.numberOfChannels
    j.bitrate = f.bitrate && Math.round(f.bitrate)
    if (f.duration && Number.isFinite(f.duration)) j.duration = f.duration
  } catch {
    /* Unsupported containers are still playable by other decoders. */
  }
}
export function betterQuality(before?: string, after?: string) {
  const a = deliveredLevel(before),
    b = deliveredLevel(after)
  return a !== undefined && b !== undefined && audioLevels.indexOf(b) > audioLevels.indexOf(a)
}
