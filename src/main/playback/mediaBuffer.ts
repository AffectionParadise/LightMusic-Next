import { createReadStream, lstatSync, readdirSync, unlinkSync } from 'node:fs'
import { open, lstat, unlink, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { Local, Prefs } from '../../shared/model'
import { preferredAudio } from '../../shared/quality'

export const MiB = 1024 * 1024
type Settings = Pick<Prefs, 'bufferMiB' | 'bufferSeconds'>
export function bufferBudget(settings: Settings, total: number, duration: number, bitrate?: number) {
  const ceiling = settings.bufferMiB * MiB
  const bytesPerSecond = total > 0 && duration > 0 ? total / duration : (bitrate || 0) / 8
  return !settings.bufferSeconds || !(bytesPerSecond > 0)
    ? ceiling
    : Math.min(ceiling, Math.max(1, Math.ceil(bytesPerSecond * settings.bufferSeconds)))
}
type Entry = { path: string; size: number; mime: string; label: string; via?: string }
export type Writer = { write: (chunk: Uint8Array) => Promise<void>; finish: (ok: boolean) => Promise<void> }

// The queue fills while the consumer is busy, but its first chunk is available
// immediately. Never tee to an unbounded second stream for a slow disk.
export function readAhead(
  body: ReadableStream<Uint8Array>,
  limit: number,
  writer?: Writer,
  measured?: (queued: number) => void
) {
  const reader = body.getReader()
  let closed = false
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const { value, done } = await reader.read()
          if (closed) return
          if (done) {
            await writer?.finish(true)
            if (!closed) controller.close()
            return
          }
          controller.enqueue(value)
          measured?.(limit - (controller.desiredSize ?? limit))
          await writer?.write(value)
        } catch (error) {
          await writer?.finish(false)
          if (!closed) controller.error(error)
        }
      },
      async cancel(reason) {
        closed = true
        await Promise.allSettled([reader.cancel(reason), writer?.finish(false)])
      }
    },
    { highWaterMark: limit, size: (chunk) => chunk.byteLength }
  )
}

export function fullLength(response: Response) {
  const range = response.headers.get('content-range')
  const size = Number(range ? range.split('/')[1] : response.headers.get('content-length'))
  return Number.isSafeInteger(size) && size > 0 ? size : 0
}

// Session-only index. No URLs, API responses or authorization data go to disk.
// Only a complete, length-checked audio response may serve future byte ranges.
export class AudioCache {
  private hits = 0
  private last = { budget: 0, peak: 0 }
  metrics() {
    return { ...this.last, hits: this.hits }
  }
  measure(budget: number) {
    const request = (this.last = { budget, peak: 0 })
    return (queued: number) => {
      request.peak = Math.max(request.peak, queued)
    }
  }
  private entries = new Map<string, Entry>()
  private pending = new Map<string, Entry>()
  private readers = new Set<ReturnType<typeof createReadStream>>()
  busy(path: string) {
    for (const item of this.pending.values()) if (item.path === path) return true
    for (const reader of this.readers) if (reader.path === path) return true
    return false
  }
  forget(path: string) {
    for (const [key, item] of this.entries) {
      if (item.path === path) {
        this.entries.delete(key)
        return
      }
    }
  }
  constructor(private dir: string) {}
  private capacity = 256 * MiB
  setLimit(mib: number) {
    this.capacity = mib * MiB
    this.reserve(0)
  }
  private reserve(size: number) {
    let used = [...this.pending.values(), ...this.entries.values()].reduce((n, e) => n + e.size, size)
    for (const [k, e] of this.entries) {
      if (used <= this.capacity) break
      if (this.busy(e.path)) continue
      this.entries.delete(k)
      used -= e.size
      void unlink(e.path).catch(() => {})
    }
    return used <= this.capacity
  }
  clear() {
    this.entries.clear()
    this.pending.clear()
    let freed = 0
    let names: string[]
    try {
      names = readdirSync(this.dir)
    } catch {
      return 0
    }
    for (const name of names) {
      if (!/^stream-[a-f0-9-]{36}\.tmp$/.test(name)) continue
      try {
        const path = join(this.dir, name)
        const info = lstatSync(path)
        if (!info.isFile() || info.nlink !== 1) continue
        unlinkSync(path)
        freed += info.size
      } catch {
        /* open files are reclaimed on the next cleanup */
      }
    }
    return freed
  }
  key(t: Local, p: Prefs) {
    if (
      !p.diskCache ||
      t.video ||
      t.format === 'M3U8' ||
      !t.source ||
      t.restricted ||
      t.noDownload ||
      t.path
    )
      return ''
    return JSON.stringify([t.source, t.id, preferredAudio(p), p.javaResolvers])
  }
  // Analysis may only observe a committed full entry. It never opens
  // a network request, consumes a playback hit or changes LRU order.
  private completed = new Set<(key: string) => void>()
  async completeFile(key: string, signal: AbortSignal) {
    if (!key || signal.aborted) return
    if (!this.entries.has(key)) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          this.completed.delete(onReady)
          signal.removeEventListener('abort', finish)
          resolve()
        }
        const onReady = (ready: string) => {
          if (key === ready) finish()
        }
        this.completed.add(onReady)
        signal.addEventListener('abort', finish, { once: true })
      })
    }
    const entry = this.entries.get(key)
    if (!entry || signal.aborted) return
    const info = await lstat(entry.path).catch(() => undefined)
    if (
      !signal.aborted &&
      info?.isFile() &&
      info.nlink === 1 &&
      info.size === entry.size &&
      this.entries.get(key) === entry
    )
      return { path: entry.path, size: entry.size }
  }
  async hit(key: string, range: string | null) {
    const e = this.entries.get(key)
    if (!e) return
    const m = range?.match(/^bytes=(\d*)-(\d*)$/)
    if (range && !m) return
    const start = m ? (m[1] ? +m[1] : Math.max(0, e.size - Number(m[2]))) : 0
    const end = m?.[1] && m[2] ? Math.min(+m[2], e.size - 1) : e.size - 1
    if (start > end || start < 0) return
    const stat = await lstat(e.path).catch(() => undefined)
    if (this.entries.get(key) !== e) return
    if (!stat?.isFile() || stat.nlink !== 1 || stat.size !== e.size) {
      this.entries.delete(key)
      return
    }
    const headers = new Headers({
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'Content-Type': e.mime,
      'Content-Length': String(end - start + 1)
    })
    if (m) headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + e.size)
    this.entries.delete(key)
    this.entries.set(key, e)
    this.hits++
    const reader = createReadStream(e.path, { start, end })
    this.readers.add(reader)
    reader.once('close', () => {
      this.readers.delete(reader)
      this.reserve(0)
    })
    const body = Readable.toWeb(reader) as ReadableStream<Uint8Array>
    return { response: new Response(body, { status: m ? 206 : 200, headers }), label: e.label, via: e.via }
  }
  async begin(key: string, r: Response, label: string, via?: string): Promise<Writer | undefined> {
    const size = fullLength(r),
      range = r.headers.get('content-range')
    if (
      !key ||
      !r.ok ||
      !size ||
      size > Math.min(128 * MiB, this.capacity) ||
      this.pending.has(key) ||
      this.entries.has(key) ||
      (r.status !== 200 && r.status !== 206) ||
      (r.status === 206 && range !== 'bytes 0-' + (size - 1) + '/' + size) ||
      (range && range !== 'bytes 0-' + (size - 1) + '/' + size) ||
      /no-store/i.test(r.headers.get('cache-control') || '')
    )
      return
    if (!this.reserve(size)) return
    const entry = {
      path: join(this.dir, 'stream-' + crypto.randomUUID() + '.tmp'),
      size,
      label,
      via,
      mime: r.headers.get('content-type') || 'audio/mpeg'
    }
    this.pending.set(key, entry)
    const active = () => this.pending.get(key) === entry
    let file: FileHandle
    try {
      file = await open(entry.path, 'wx', 0o600)
    } catch {
      if (active()) this.pending.delete(key)
      return
    }
    let count = 0,
      closed = false
    const finish = async (ok: boolean) => {
      if (closed) return
      closed = true
      await file.close().catch(() => {
        ok = false
      })
      if (ok && count === size && active() && this.reserve(0)) {
        this.entries.set(key, entry)
        for (const notify of this.completed) notify(key)
      } else await unlink(entry.path).catch(() => {})
      if (active()) this.pending.delete(key)
    }
    return {
      finish,
      async write(chunk) {
        if (closed) return
        if (!active() || count + chunk.byteLength > size) return finish(false)
        try {
          await file.writeFile(chunk)
          count += chunk.byteLength
        } catch {
          await finish(false)
        }
      }
    }
  }
}
