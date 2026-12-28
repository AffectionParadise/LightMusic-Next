import type { WriteStream } from 'node:fs'
import type { Job } from '../../shared/model'

type Sink = {
  readonly bytesWritten: number
  readonly destroyed: boolean
  readonly writableEnded: boolean
  flush: (ack: (error?: Error | null) => void) => void
}

type Held = {
  release: () => void
  ready: boolean
  expiry: ReturnType<typeof setTimeout>
  waiting: Promise<void>
}

// 弱 ETag 不能标识另一次 HTTP 响应，故短暂同时保留本次响应、读取器及文件句柄。
// 断线或重启后不保留地址、部分文件标记或续传标志。
export class LivePauses {
  private writers = new Map<Job, Sink>()
  private holds = new Map<Job, Held>()
  constructor(
    private changed: () => void,
    private expired: (job: Job) => void
  ) {}
  attach(job: Job, writer: WriteStream, signal: AbortSignal) {
    return this.attachSink(
      job,
      {
        get bytesWritten() {
          return writer.bytesWritten
        },
        get destroyed() {
          return writer.destroyed
        },
        get writableEnded() {
          return writer.writableEnded
        },
        flush: (ack) => {
          writer.write(Buffer.alloc(0), ack)
        }
      },
      signal
    )
  }
  attachSink(job: Job, writer: Sink, signal: AbortSignal) {
    this.writers.set(job, writer)
    const detach = () => {
      signal.removeEventListener('abort', detach)
      // 用户暂停期间断线不能重启任务。
      if (!signal.aborted && this.holds.has(job)) this.expired(job)
      this.release(job)
      this.writers.delete(job)
    }
    signal.addEventListener('abort', detach, { once: true })
    return detach
  }
  get count() {
    return this.holds.size
  }
  waiting(job: Job) {
    return this.holds.get(job)?.waiting
  }
  pause(job: Job) {
    const writer = this.writers.get(job)
    if (
      !writer ||
      writer.destroyed ||
      writer.writableEnded ||
      !writer.bytesWritten ||
      writer.bytesWritten >= job.total ||
      this.holds.size >= 4 ||
      this.holds.has(job)
    )
      return false
    let release!: () => void
    const waiting = new Promise<void>((resolve) => {
      release = resolve
    })
    const held: Held = {
      waiting,
      release,
      ready: false,
      expiry: setTimeout(() => {
        if (this.holds.get(job) === held) this.expired(job)
      }, 30000)
    }
    held.expiry.unref()
    job.busy = true
    this.holds.set(job, held)
    // 生产者在交出数据前检查开关，此屏障还确认已提交文件系统的写入。
    writer.flush((error) => {
      if (this.holds.get(job) !== held) return
      if (error || writer.bytesWritten >= job.total) {
        this.release(job)
        delete job.busy
        return
      }
      held.ready = true
      job.bytes = writer.bytesWritten
      job.state = '已暂停'
      delete job.speed
      delete job.busy
      if (process.env.LIGHTMUSIC_TAG_TEST === '1') console.error('LM_CHECK park.' + job.bytes)
      this.changed()
    })
    return true
  }
  resume(job: Job) {
    const held = this.holds.get(job)
    if (!held?.ready) return false
    const writer = this.writers.get(job)
    if (!writer || writer.destroyed || writer.bytesWritten !== job.bytes) {
      this.expired(job)
      return true
    }
    job.state = '下载中'
    delete job.startAt
    job.resumedBytes = writer.bytesWritten
    if (process.env.LIGHTMUSIC_TAG_TEST === '1') console.error('LM_CHECK continue.' + writer.bytesWritten)
    this.release(job)
    return true
  }
  private release(job: Job) {
    const held = this.holds.get(job)
    if (!held) return
    clearTimeout(held.expiry)
    this.holds.delete(job)
    held.release()
  }
}
