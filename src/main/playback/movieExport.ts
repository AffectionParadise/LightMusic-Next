import { extname, resolve } from 'node:path'
import { lyricBand, movieSeconds, type MovieCodec, type MovieRequest, type MovieStatus } from '../../shared/lyricMovie'
import { testVp9, vp9Movie } from './vp9'
import { AlphaMovie, testAlphaEncoder, validFormat } from '../../services/media/alphaMovie'
import { proResJob, testProRes } from './proRes'
import { canDecodeAudio, moviePcm, usableAudio } from './movieAudio'

type Job = {
  token: string
  session: number
  controller: AbortController
  movie?: AlphaMovie | Awaited<ReturnType<typeof vp9Movie>>
  proRes?: Awaited<ReturnType<typeof proResJob>>
  pending?: Promise<void>
  closing?: Promise<void>
  timer?: ReturnType<typeof setTimeout>
}
type AudioContext = {
  track?: string
  root: string
  cache: string
  choose: () => Promise<string | undefined>
  current: () => boolean
}
function valid(value: unknown): value is MovieRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const r = value as MovieRequest
  if (typeof r.token !== 'string' || !/^[a-f0-9-]{36}$/.test(r.token)) return false
  const fields = Object.keys(r)
  const only = (...keys: string[]) => fields.every((k) => k === 'type' || k === 'token' || keys.includes(k))
  if (r.type === 'audio') return only('session') && Number.isSafeInteger(r.session)
  if (r.type === 'start') {
    if (
      !only('format', 'session', 'audio', 'start', 'codec') ||
      (r.codec !== undefined && r.codec !== 'qtrle' && r.codec !== 'prores' && r.codec !== 'vp9') ||
      !Number.isSafeInteger(r.session) ||
      !validFormat(r.format)
    )
      return false
    const start = r.start === undefined ? 0 : r.start
    return (
      (r.audio === undefined || r.audio === 'none' || r.audio === 'track' || r.audio === 'file') &&
      Number.isFinite(start) &&
      start >= 0 &&
      start + r.format.frames / r.format.fps <= movieSeconds + 1 / r.format.fps
    )
  }
  if (r.type === 'append')
    return (
      only('index', 'rgba', 'top', 'repeat') &&
      Number.isInteger(r.index) &&
      r.index >= 0 &&
      r.index < movieSeconds * 60 &&
      (r.top === undefined || (Number.isInteger(r.top) && r.top >= 0 && r.top < 1920)) &&
      (r.repeat === undefined || (Number.isInteger(r.repeat) && r.repeat >= 1 && r.repeat <= 60)) &&
      r.rgba instanceof Uint8Array &&
      r.rgba.length <= 1920 * lyricBand(1080) * 4
    )
  return only() && (r.type === 'cancel' || r.type === 'finish' || r.type === 'probe' ||
    r.type === 'probeProRes' || r.type === 'probeVp9')
}
export class MovieExport {
  private active?: Job
  private probes: Partial<Record<'prores' | 'vp9', Promise<boolean>>> = {}
  private canEncode(runtime: AudioContext, codec: 'prores' | 'vp9') {
    return this.probes[codec] ??= (codec === 'prores' ? testProRes(runtime) : testVp9(runtime)).then(ok => {
      if (!ok) delete this.probes[codec]
      return ok
    })
  }
  async cancel() {
    const job = this.active
    if (!job) return
    if (!job.closing) {
      // 窗口关闭、超时和用户取消可以重叠。先登记清理任务，再同步通知中止监听器。
      clearTimeout(job.timer)
      job.closing = Promise.resolve().then(async () => {
        try {
          await job.pending?.catch(() => undefined)
          await job.movie?.cancel()
          await job.proRes?.cancel()
        } finally {
          if (this.active === job) this.active = undefined
        }
      })
      job.controller.abort()
    }
    await job.closing
  }
  private arm(job: Job) {
    clearTimeout(job.timer)
    job.timer = setTimeout(() => {
      if (job === this.active) void this.cancel()
    }, 30000)
  }
  async handle(
    value: unknown,
    session: number,
    pick: (codec: MovieCodec) => Promise<string | undefined>,
    audio?: AudioContext
  ): Promise<MovieStatus> {
    if (!valid(value)) return 'error'
    const { token } = value
    let owned: Job | undefined
    try {
      if (value.type === 'probe') return testAlphaEncoder() ? 'ok' : 'error'
      if (value.type === 'probeProRes' || value.type === 'probeVp9') {
        const codec = value.type === 'probeProRes' ? 'prores' : 'vp9'
        return audio && await this.canEncode(audio, codec) ? 'ok' : 'unavailable'
      }
      if (value.type === 'audio') {
        if (!audio || session !== value.session || !canDecodeAudio(audio.root, audio.cache))
          return 'unavailable'
        return audio.track ? 'local' : 'external'
      }
      if (value.type === 'start') {
        if (this.active || session !== value.session) return 'error'
        const job: Job = { token, session, controller: new AbortController() }
        owned = job
        this.active = job
        const { signal } = job.controller
        if (value.codec && value.codec !== 'qtrle' && (!audio || !await this.canEncode(audio, value.codec)))
          throw Error('encoder')
        if (signal.aborted) return 'cancel'
        const merge = value.audio === 'track' || value.audio === 'file'
        if (merge && (!audio || !canDecodeAudio(audio.root, audio.cache))) throw Error('decode')
        const source =
          value.audio === 'file'
            ? await audio?.choose()
            : value.audio === 'track'
              ? audio?.track
              : undefined
        if (signal.aborted) return 'cancel'
        if (audio && !audio.current()) throw Error('changed')
        if (value.audio === 'file' && !source) {
          this.active = undefined
          return 'cancel'
        }
        if (merge && !usableAudio(source)) throw Error('decode')
        const output = await pick(value.codec ?? 'qtrle')
        if (signal.aborted) return 'cancel'
        if (!output) {
          this.active = undefined
          return 'cancel'
        }
        if (audio && !audio.current()) throw Error('changed')
        const ext = value.codec === 'vp9' ? '.webm' : '.mov'
        if (extname(output).toLowerCase() !== ext || (source && resolve(source) === resolve(output)))
          throw Error('output')
        job.pending = (async () => {
          if (value.codec === 'prores' && audio) job.proRes = await proResJob(output, audio, merge)
          signal.throwIfAborted()
          const movie = (job.movie = value.codec === 'vp9' && audio
            ? await vp9Movie(output, audio, value.format, merge, () => audio.current())
            : await AlphaMovie.create(job.proRes?.path ?? output, value.format))
          signal.throwIfAborted()
          if (merge && source && audio)
            await movie.audio(moviePcm(source, value.start ?? 0, audio.root, audio.cache, signal), signal)
        })()
        await job.pending
        if (signal.aborted) return 'cancel'
        if (audio && !audio.current()) throw Error('changed')
        job.pending = undefined
        this.arm(job)
        return 'ok'
      }
      const job = this.active
      if (!job || token !== job.token) return 'error'
      owned = job
      if (value.type === 'cancel') {
        await this.cancel()
        return 'cancel'
      }
      if (session !== job.session) throw Error('changed')
      if (!job.movie || job.pending || job.controller.signal.aborted) return 'error'
      clearTimeout(job.timer)
      if (value.type === 'finish') {
        // 选择输出后可能已经换曲。开始封装前检查，发布前仍由编码器复核。
        if (audio && !audio.current()) throw Error('changed')
        const signal = job.controller.signal
        job.pending = job.movie.finish(signal).then(() => job.proRes?.finish(signal, () => !!audio?.current()))
        await job.pending
        if (this.active === job) this.active = undefined
        return 'ok'
      }
      if (value.type !== 'append') return 'error'
      job.pending = job.movie.append(value.index, value.rgba, value.top, value.repeat)
      await job.pending
      if (job.controller.signal.aborted) return 'cancel'
      job.pending = undefined
      this.arm(job)
      return 'ok'
    } catch (error) {
      // 旧对话框可能在同一会话复用令牌后才报错，只允许本次请求清理原实例。
      if (owned?.controller.signal.aborted) return 'cancel'
      if (owned && this.active === owned) await this.cancel()
      if ((error as NodeJS.ErrnoException).code === 'ENOSPC') return 'space'
      if (
        error instanceof Error &&
        (error.message === 'short' || error.message === 'changed' || error.message === 'decode' || error.message === 'encoder')
      )
        return error.message
      return 'error'
    }
  }
}
