import { randomUUID } from 'node:crypto'
import { link, lstat, open, rename, unlink, type FileHandle } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join } from 'node:path'
import { isPvRequest, type PvFormat, type PvRequest, type PvResponse } from '../../shared/pvEditor'
import { moviePcm } from './movieAudio'

type Context = {
  current: () => boolean
  choose: (name: string, format: PvFormat) => Promise<string | undefined>
  source?: string
  root: string
  cache: string
}
type Target = { token: string; path: string; partial: string; format: PvFormat
  auto: boolean; size: number; file?: FileHandle; current: () => boolean; timer?: ReturnType<typeof setTimeout> }

const ok = { status: 'ok' } as const
const error = { status: 'error' } as const
const cancel = { status: 'cancel' } as const
const limits = { json: 32, lrc: 4, wav: 512, zip: 4096, mp4: 16384 }
const missing = (cause: unknown) => (cause as NodeJS.ErrnoException)?.code === 'ENOENT'

function outputName(input: string, format: PvFormat) {
  const stem = input.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim().slice(0, 68).replace(/[. ]+$/, '')
  return (stem && !/^(con|nul|prn|aux|com\d|lpt\d)(\.|$)/i.test(stem) ? stem : 'LightMusic-PV') + '.' + format
}

// 一键导出只复用本次应用内已成功写入的目录。用硬链接原子占位，同名和并发导出均不覆盖。
async function publish(job: Target, live: () => boolean) {
  if (!live()) return
  if (!job.auto) {
    await rename(job.partial, job.path)
    return basename(job.path)
  }
  const stem = job.path.slice(0, -4)
  for (let n = 0; n < 1000; n++) {
    const dest = n ? stem + ' (' + n + ').mp4' : job.path
    try {
      await link(job.partial, dest)
      await unlink(job.partial).catch(() => {})
      return basename(dest)
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException)?.code !== 'EEXIST') throw cause
      // 同名占位等待期间可能已取消。原窗口仍在也不能让旧任务继续尝试下一个编号。
      if (!live()) return
    }
  }
  throw Error('occupied')
}

export class PvFiles {
  private job?: Target
  private pending?: Promise<PvResponse>
  private lastDirectory?: string
  private audio?: { token: string; controller: AbortController }

  private async readTrack(token: string, ctx: Context): Promise<PvResponse> {
    if (!ctx.source || !ctx.current()) return { status: 'unavailable' }
    this.audio?.controller.abort()
    const controller = new AbortController()
    this.audio = { token, controller }
    try {
      const frames: Buffer[] = []
      let length = 0
      for await (const frame of moviePcm(ctx.source, 0, ctx.root, ctx.cache, controller.signal)) {
        if (!ctx.current() || controller.signal.aborted) return cancel
        length += frame.byteLength
        if (length > 128 * 1024 * 1024) return { status: 'limit' }
        frames.push(Buffer.from(frame))
      }
      if (controller.signal.aborted || !ctx.current()) return cancel
      if (!length || length % 4) return error
      return { ...ok, pcm: Buffer.concat(frames, length) }
    } catch {
      return controller.signal.aborted ? cancel : error
    } finally {
      if (this.audio?.controller === controller) this.audio = undefined
    }
  }

  private async discard(job: Target) {
    clearTimeout(job.timer)
    if (job.file) {
      await job.file.close().catch(() => {})
      await unlink(job.partial).catch(() => {})
    }
    if (this.job === job) this.job = undefined
  }

  async stop(token?: string) {
    if (!token || this.audio?.token === token) this.audio?.controller.abort()
    const job = this.job
    if (!job || (token && token !== job.token)) return
    this.job = undefined
    clearTimeout(job.timer)
    // 正在选择目录或写入时只作废资格，文件由持有它的操作在返回时清理。
    if (this.pending) await this.pending
    else await this.discard(job)
  }

  async handle(input: unknown, ctx: Context): Promise<PvResponse> {
    if (!isPvRequest(input)) return error
    if (input.type === 'cancel') {
      await this.stop(input.token)
      return cancel
    }
    if (input.type === 'audio') return this.readTrack(input.token, ctx)
    if (this.pending) return error
    const task = this.process(input, ctx)
    this.pending = task
    try { return await task }
    finally { if (this.pending === task) this.pending = undefined }
  }

  private async process(r: PvRequest, ctx: Context): Promise<PvResponse> {
    if (r.type === 'begin') {
      if (this.job) return error
      this.job = { token: r.token, format: r.format, size: 0, path: '', partial: '',
        auto: r.quick && !!this.lastDirectory, current: ctx.current }
    }
    const job = this.job
    if (!job || r.token !== job.token) return error
    clearTimeout(job.timer)
    job.timer = undefined
    const live = () => this.job === job && job.current() && ctx.current()
    try {
      if (!live()) return cancel
      if (r.type === 'begin') {
        const name = outputName(r.name, r.format)
        const dest = job.auto ? join(this.lastDirectory!, name) : await ctx.choose(name, r.format)
        if (!dest || !live()) return cancel
        if (!isAbsolute(dest) || extname(dest).toLowerCase() !== '.' + r.format) throw Error('extension')
        const existing = await lstat(dest).catch(cause => {
          if (!missing(cause)) throw cause
        })
        if (existing && !existing.isFile()) throw Error('invalid-output')
        if (!live()) return cancel
        job.path = dest
        job.partial = join(dirname(dest), '.lightmusic-' + randomUUID() + '.part')
        job.file = await open(job.partial, 'wx+', 0o600)
      } else if (!job.file) throw Error('closed')
      else if (r.type === 'reset') {
        await job.file.truncate(0)
        job.size = 0
      } else if (r.type === 'write') {
        const end = r.offset + r.bytes.length
        // 封装器收尾时会回填 MP4 头，但不允许跳越尚未写入的文件区间。
        if (r.offset > job.size || end > limits[job.format] * 1024 * 1024) throw Error('size')
        for (let sent = 0; sent < r.bytes.length;) {
          if (!live()) return cancel
          const { bytesWritten } = await job.file.write(r.bytes, sent, r.bytes.length - sent, r.offset + sent)
          if (!bytesWritten) throw Error('short-write')
          sent += bytesWritten
        }
        job.size = Math.max(job.size, end)
      } else if (r.type === 'finish') {
        if (!job.size) throw Error('empty')
        if (job.format === 'mp4') {
          const header = Buffer.alloc(8)
          await job.file.read(header, 0, 8, 0)
          if (header.toString('ascii', 4) !== 'ftyp') throw Error('invalid-stream')
        }
        await job.file.sync()
        await job.file.close()
        const name = await publish(job, live)
        if (!name) return cancel
        job.file = undefined
        if (job.format === 'mp4') this.lastDirectory = dirname(job.path)
        this.job = undefined
        return { ...ok, name }
      } else throw Error('invalid')
      if (!live()) return cancel
      job.timer = setTimeout(() => { if (this.job === job) void this.stop(job.token) }, 120000)
      return ok
    } catch {
      if (job.auto) this.lastDirectory = undefined
      return error
    } finally {
      if (!job.timer || !live()) await this.discard(job)
    }
  }
}
