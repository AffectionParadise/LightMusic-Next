import type { MovieRequest, MovieStatus } from '../../../../shared/lyricMovie'
import type { Bridge } from '../../../../shared/model'
import type { exportFrames } from './movieFrames'

export type MovieTask = { done: number; stage: 'start' | 'render' | 'finish' | 'cancel' }
type Job = { token: string; done: number; cancelling: boolean; stop?: Promise<MovieStatus | undefined> }
type Start = Omit<Extract<MovieRequest, { type: 'start' }>, 'type' | 'token' | 'session'>

// 一个会话最多占用一个导出任务。取消与正在等待的写入可能同时返回，只有取消方可以解除忙碌状态。
export function movieSession(
  session: number,
  call: Bridge['lyricMovie'],
  update: (task?: MovieTask) => void,
  report: (status?: MovieStatus) => void
) {
  let closed = false
  let pending: Job | undefined
  function stop(job: Job) {
    job.stop ??= call({ type: 'cancel', token: job.token }).catch(() => undefined)
    return job.stop
  }

  async function cancel() {
    const job = pending
    if (!job || job.cancelling) return
    job.cancelling = true
    update({ stage: 'cancel', done: job.done })
    await stop(job)
    if (closed) return
    pending = undefined
    update()
    report('cancel')
  }

  async function save(options: Start, painter: () => ReturnType<typeof exportFrames>) {
    if (closed || pending) return
    const token = crypto.randomUUID()
    const job = { token, done: 0, cancelling: false }
    pending = job
    const active = () => pending === job && !job.cancelling
    const frames = options.format.frames
    report()
    update({ stage: 'start', done: 0 })
    try {
      const ready = await call({ ...options, token, type: 'start', session })
      if (!active()) return
      if (ready !== 'ok') {
        report(ready)
        return
      }
      const render = painter()
      let last = -Infinity
      while (job.done < frames) {
        const sample = render(job.done)
        const result = await call({ token, type: 'append', index: job.done, ...sample })
        if (!active()) return
        if (result !== 'ok') {
          await stop(job)
          if (active()) report(result)
          return
        }
        job.done += sample.repeat
        if (performance.now() - last > 90) {
          update({ stage: 'render', done: job.done })
          last = performance.now()
        }
      }
      update({ stage: 'finish', done: frames })
      const finished = await call({ token, type: 'finish' })
      if (active()) report(finished)
    } catch {
      if (active()) {
        await stop(job)
        if (active()) report('error')
      }
    } finally {
      if (active()) {
        pending = undefined
        update()
      }
    }
  }
  function close() {
    closed = true
    const job = pending
    pending = undefined
    if (job && !job.cancelling) void stop(job)
  }
  return { save, cancel, close }
}
