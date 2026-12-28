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
// 两首不同歌曲共享压缩数据预算，单曲循环仅观察并解码一份完整响应来获取两端边界。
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

// 消费者繁忙时队列继续填充，首块可立即读取。慢磁盘不得分流至无界的第二条流。
export function readAhead(
  body: ReadableStream<Uint8Array>,
  limit: number,
  writer?: Writer,
  measured?: (queued: number) => void,
  observer?: Writer
) {
  // 解码器慢或暂停不能阻止 AutoMix 在磁盘取得完整输入。限容观察器通过磁盘写入器拉取，
  // 不重复读网或另建未写块队列。
  if (observer) {
    if (writer) body = queued(body, 0, writer)
    writer = observer
  }
  // 解码器可能数秒后停止拉取，独立填充限量内存预留区。两个队列均引用同一批字节。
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

// 索引仅在会话内有效，网址、接口响应和授权数据均不落盘。仅长度校验通过的完整音频响应可供应后续范围读取。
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
  // 启动时先等此步骤完成再注册媒体协议，防止延迟清理旧文件时误删已启用的播放缓存。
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
          // 文件被占用或目录正在消失时可留待下次会话处理。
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
        /* 已打开的文件留待下次清理回收。 */
      }
    }
    return freed
  }
  // 仅接受文件的调用方不会拿到临时键。播放与 AutoMix 可选择共用同一内存条目，无需写入临时文件。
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
  // 分析只观察已提交的完整条目，不发网络请求、不消耗播放命中次数，也不改变 LRU 顺序。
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
    // 丢弃过期索引，避免删除已替换的文件。
    this.entries.delete(key)
    return false
  }
  private async analysisEntry(key: string, signal: AbortSignal, repeat: boolean) {
    // 失效缓存不能抢在新完整响应前生效。保留循环监听器，等待新提交或会话取消。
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
        // 已清除的内存条目仍供应其活动解码器，active() 阻止清除后再次提交或复用。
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
