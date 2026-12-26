import { createReadStream, lstatSync, readdirSync, unlinkSync } from 'node:fs'
import { open, lstat, unlink, readdir, type FileHandle } from 'node:fs/promises'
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
const memoryLimit = 64 * MiB
// Two different songs share this compressed-data budget. A single repeat
// observes and decodes just one complete response for both boundaries.
export function mixInputLimit(singleRepeat = false) {
  return singleRepeat ? memoryLimit : memoryLimit / 2
}
type Entry = {
  path: string
  stamp?: { ino: number; mtimeMs: number }
  memory?: Buffer
  size: number
  mime: string
  label: string
  via?: string
  retryAt?: number
}
export type Writer = {
  write: (chunk: Uint8Array) => Promise<void>
  finish: (ok: boolean) => Promise<void>
  memory?: Buffer
}

// The queue fills while the consumer is busy, but its first chunk is available
// immediately. Never tee to an unbounded second stream for a slow disk.
export function readAhead(
  body: ReadableStream<Uint8Array>,
  limit: number,
  writer?: Writer,
  measured?: (queued: number) => void,
  observer?: Writer
) {
  // A slow or paused decoder must not stall a complete AutoMix input on
  // disk. Let the bounded observer pull through the disk writer, without
  // a second network read or an independent queue of unwritten chunks.
  if (observer) {
    if (writer) body = queued(body, 0, writer)
    writer = observer
  }
  // The decoder can stop pulling after a few seconds. Fill the bounded RAM
  // reservation independently. Both queues hold views of the same bytes.
  if (writer?.memory) {
    const full = queued(body, writer.memory.byteLength + 1, writer)
    return queued(full, limit, undefined, measured)
  }
  return queued(body, limit, writer, measured)
}

function queued(
  body: ReadableStream<Uint8Array>,
  limit: number,
  writer?: Writer,
  measured?: (queued: number) => void
) {
  const reader = body.getReader()
  let closed = false
  let offset = 0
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
          if (writer?.memory) {
            const end = offset + value.byteLength
            if (end > writer.memory.length) throw Error('Audio exceeds advertised length')
            await writer.write(value)
            if (closed) return
            controller.enqueue(writer.memory.subarray(offset, end))
            offset = end
          } else {
            controller.enqueue(value)
            measured?.(limit - (controller.desiredSize ?? limit))
            await writer?.write(value)
          }
        } catch (error) {
          await writer?.finish(false)
          void reader.cancel(error).catch(() => {})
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
    let reservedBytes = 0
    for (const entry of this.pending.values()) if (entry.memory) reservedBytes += entry.size
    return { ...this.last, hits: this.hits, replayBytes: this.memoryBytes(), reservedBytes,
      writing: this.pending.size, readers: this.readers.size }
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
  // Startup awaits this barrier before registering the media protocol. Never
  // run delayed stale-file deletion against an already active playback cache.
  async cleanPreviousSession() {
    const names = (await readdir(this.dir).catch(() => [] as string[]))
      .filter(name => /^stream-[a-f0-9-]{36}\.tmp$/.test(name))
    for (let i = 0; i < names.length; i += 4) {
      await Promise.all(names.slice(i, i + 4).map(async name => {
        const path = join(this.dir, name)
        try {
          const info = await lstat(path)
          if (info.isFile() && info.nlink === 1 && !this.busy(path) &&
              !Array.from(this.entries.values()).some(entry => entry.path === path))
            await unlink(path)
        } catch {
          // An open file or a disappearing directory can wait until the next session.
        }
      }))
    }
  }
  private capacity = 256 * MiB
  setLimit(mib: number) {
    this.capacity = mib * MiB
    this.reserve(0)
    this.reserve(0, true)
  }
  private reserve(size: number, memory = false) {
    const limit = memory ? Math.min(this.capacity, memoryLimit) : this.capacity
    let used = [...this.pending.values(), ...this.entries.values()].reduce(
      (n, e) => (Boolean(e.memory) === memory ? n + e.size : n), size
    )
    for (const [k, e] of this.entries) {
      if (used <= limit) break
      if (Boolean(e.memory) !== memory || (!memory && this.busy(e.path))) continue
      this.entries.delete(k)
      used -= e.size
      if (!memory) void unlink(e.path).catch(() => {})
    }
    return used <= limit
  }
  memoryBytes() {
    let bytes = 0
    for (const entry of this.entries.values()) if (entry.memory) bytes += entry.size
    return bytes
  }
  clearMemory() {
    const bytes = this.memoryBytes()
    for (const store of [this.entries, this.pending])
      for (const [key, entry] of store) if (entry.memory) store.delete(key)
    return bytes
  }
  clear() {
    let freed = this.clearMemory()
    this.entries.clear()
    this.pending.clear()
    let names: string[]
    try {
      names = readdirSync(this.dir)
    } catch {
      return freed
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
  // File-only callers never get a volatile key. Playback and AutoMix can
  // opt into the same RAM entry without writing it to a temporary file.
  key(t: Local, p: Prefs, replay = false) {
    if (
      (!p.diskCache && !(replay && p.memoryReplay)) ||
      t.video ||
      t.format === 'M3U8' ||
      !t.source ||
      t.restricted ||
      t.noDownload ||
      t.path
    )
      return ''
    return (p.diskCache ? '' : 'ram:') + JSON.stringify([t.source, t.id, preferredAudio(p), p.javaResolvers])
  }
  // Analysis may only observe a committed full entry. It never opens
  // a network request, consumes a playback hit or changes LRU order.
  private completed = new Set<(key: string) => void>()
  private async committed(key: string, signal: AbortSignal) {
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
    return signal.aborted ? undefined : this.entries.get(key)
  }
  private async validFile(key: string, entry: Entry) {
    const info = await lstat(entry.path).catch(() => undefined)
    if (this.entries.get(key) !== entry) return false
    if (info?.isFile() && info.nlink === 1 && info.size === entry.size &&
        info.ino === entry.stamp?.ino && info.mtimeMs === entry.stamp.mtimeMs) return true
    // Forget the stale index without unlinking a possible replacement.
    this.entries.delete(key)
    return false
  }
  private async analysisEntry(key: string, signal: AbortSignal, repeat: boolean) {
    // An invalid cache must not win the race against the fresh full response.
    // Keep the repeat listener available for a new commit or session cancellation.
    do {
      const entry = await this.committed(key, signal)
      if (!entry || signal.aborted) return
      if (this.entries.get(key) !== entry) continue
      if (entry.retryAt && entry.retryAt <= Date.now()) {
        this.drop(key, entry)
        continue
      }
      if (entry.memory || await this.validFile(key, entry)) {
        if (!signal.aborted && this.entries.get(key) === entry) return entry
      }
    } while (repeat && !signal.aborted)
  }
  async mixInput(key: string, signal: AbortSignal, singleRepeat = false) {
    const entry = await this.analysisEntry(key, signal, singleRepeat)
    if (!entry || signal.aborted) return
    if (!entry.memory) return { path: entry.path, size: entry.size }
    if (entry.memory.length <= mixInputLimit(singleRepeat)) return { bytes: entry.memory }
  }
  async completeFile(key: string, signal: AbortSignal) {
    const entry = await this.analysisEntry(key, signal, false)
    if (entry && !entry.memory && !signal.aborted) return { path: entry.path, size: entry.size }
  }
  private drop(key: string, entry: Entry) {
    this.entries.delete(key)
    if (!entry.memory) void unlink(entry.path).catch(() => {})
  }
  forgetDowngrades() {
    for (const [key, entry] of this.entries) if (entry.retryAt) this.drop(key, entry)
    for (const [key, entry] of this.pending) if (entry.retryAt) this.pending.delete(key)
  }
  async hit(key: string, range: string | null, allowDowngrade = true) {
    const e = this.entries.get(key)
    if (!e) return
    if (e.retryAt && (!allowDowngrade || e.retryAt <= Date.now())) {
      this.drop(key, e)
      return
    }
    const m = range?.match(/^bytes=(\d*)-(\d*)$/)
    if (range && (!m || (!m[1] && !m[2]))) return
    const start = m ? (m[1] ? +m[1] : Math.max(0, e.size - Number(m[2]))) : 0
    const end = m?.[1] && m[2] ? Math.min(+m[2], e.size - 1) : e.size - 1
    if (start > end || start < 0) return
    if (!e.memory && !(await this.validFile(key, e))) return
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
    if (e.memory) {
      const data = e.memory
      let offset = start
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          const next = Math.min(end + 1, offset + 64 * 1024)
          controller.enqueue(Uint8Array.from(data.subarray(offset, next)))
          offset = next
          if (offset > end) controller.close()
        }
      })
      return { response: new Response(body, { status: m ? 206 : 200, headers }), label: e.label, via: e.via }
    }
    const reader = createReadStream(e.path, { start, end })
    this.readers.add(reader)
    reader.once('close', () => {
      this.readers.delete(reader)
      this.reserve(0)
    })
    const body = Readable.toWeb(reader) as ReadableStream<Uint8Array>
    return { response: new Response(body, { status: m ? 206 : 200, headers }), label: e.label, via: e.via }
  }
  async begin(
    key: string,
    r: Response,
    label: string,
    via?: string,
    downgraded = false
  ): Promise<Writer | undefined> {
    const memory = key.startsWith('ram:')
    const size = fullLength(r),
      range = r.headers.get('content-range')
    if (
      !key ||
      !r.ok ||
      !size ||
      size > Math.min(memory ? memoryLimit : 128 * MiB, this.capacity) ||
      this.pending.has(key) ||
      this.entries.has(key) ||
      (r.status !== 200 && r.status !== 206) ||
      (r.status === 206 && range !== 'bytes 0-' + (size - 1) + '/' + size) ||
      (range && range !== 'bytes 0-' + (size - 1) + '/' + size) ||
      /no-store/i.test(r.headers.get('cache-control') || '')
    )
      return
    if (!this.reserve(size, memory)) return
    const entry: Entry = {
      memory: memory ? Buffer.alloc(size) : undefined,
      retryAt: downgraded ? Date.now() + 10 * 60 * 1000 : undefined,
      path: memory ? '' : join(this.dir, 'stream-' + crypto.randomUUID() + '.tmp'),
      size,
      label,
      via,
      mime: r.headers.get('content-type') || 'audio/mpeg'
    }
    this.pending.set(key, entry)
    const active = () => this.pending.get(key) === entry
    let file: FileHandle | undefined
    try {
      if (!memory) file = await open(entry.path, 'wx', 0o600)
    } catch {
      if (active()) this.pending.delete(key)
      return
    }
    let count = 0,
      closed = false
    const finish = async (ok: boolean) => {
      if (closed) return
      closed = true
      await file?.close().catch(() => {
        ok = false
      })
      if (ok && !memory && count === size && active()) {
        const info = await lstat(entry.path).catch(() => undefined)
        if (!info?.isFile() || info.nlink !== 1 || info.size !== size) ok = false
        else entry.stamp = { ino: info.ino, mtimeMs: info.mtimeMs }
      }
      if (ok && count === size && active() && this.reserve(0, memory)) {
        this.entries.set(key, entry)
        for (const notify of this.completed) notify(key)
      } else if (!memory) await unlink(entry.path).catch(() => {})
      if (active()) this.pending.delete(key)
    }
    return {
      finish,
      memory: entry.memory,
      async write(chunk) {
        if (closed) return
        // A cleared memory entry still feeds its active decoder, but active()
        // prevents it from being committed or reused after the clear.
        if ((!entry.memory && !active()) || count + chunk.byteLength > size) return finish(false)
        try {
          if (entry.memory) entry.memory.set(chunk, count)
          else if (file) await file.writeFile(chunk)
          count += chunk.byteLength
        } catch {
          await finish(false)
        }
      }
    }
  }
}
