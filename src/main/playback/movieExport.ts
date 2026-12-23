import type { MovieRequest, MovieStatus } from '../../shared/lyricMovie'
import { AlphaMovie, testAlphaEncoder, validFormat } from '../../services/media/alphaMovie'
import { lyricBand } from '../../shared/lyricMovie'

type Job = {
  token: string
  movie?: AlphaMovie
  pending?: Promise<void>
  timer?: ReturnType<typeof setTimeout>
}

function valid(value: unknown): value is MovieRequest {
  if (!value || typeof value !== 'object') return false
  const r = value as MovieRequest
  if (typeof r.token !== 'string' || !/^[a-f0-9-]{36}$/.test(r.token)) return false
  const fields = Object.keys(r).length
  if (r.type === 'start') return fields === 4 && Number.isSafeInteger(r.session) && validFormat(r.format)
  if (r.type === 'append')
    return (
      fields === 4 &&
      Number.isInteger(r.index) &&
      r.index >= 0 &&
      r.index < 900 &&
      r.rgba instanceof Uint8Array &&
      r.rgba.length <= 1920 * lyricBand(1080) * 4
    )
  return (r.type === 'cancel' || r.type === 'finish' || r.type === 'probe') && fields === 2
}

export class MovieExport {
  private active?: Job
  async cancel() {
    const job = this.active
    if (!job) return
    this.active = undefined
    clearTimeout(job.timer)
    await job.pending?.catch(() => undefined)
    await job.movie?.cancel()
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
    pick: () => Promise<string | undefined>
  ): Promise<MovieStatus> {
    if (!valid(value)) return 'error'
    const { token } = value
    try {
      if (value.type === 'probe') return testAlphaEncoder() ? 'ok' : 'error'
      if (value.type === 'start') {
        if (this.active || session !== value.session) return 'error'
        const job: Job = { token }
        this.active = job
        const output = await pick()
        if (this.active !== job) return 'cancel'
        if (!output) {
          this.active = undefined
          return 'cancel'
        }
        const movie = await AlphaMovie.create(output, value.format)
        if (this.active !== job) {
          await movie.cancel()
          return 'cancel'
        }
        job.movie = movie
        this.arm(job)
        return 'ok'
      }
      const job = this.active
      if (!job || token !== job.token) return 'error'
      if (value.type === 'cancel') {
        await this.cancel()
        return 'cancel'
      }
      if (!job.movie || job.pending) return 'error'
      if (value.type === 'finish') {
        clearTimeout(job.timer)
        job.pending = job.movie.finish()
        await job.pending
        if (this.active === job) this.active = undefined
        return 'ok'
      }
      if (value.type !== 'append') return 'error'
      job.pending = job.movie.append(value.index, value.rgba)
      await job.pending
      if (this.active !== job) return 'cancel'
      job.pending = undefined
      this.arm(job)
      return 'ok'
    } catch {
      if (this.active?.token === token) await this.cancel()
      return 'error'
    }
  }
}
