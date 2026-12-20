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

// A weak ETag cannot identify another HTTP response. Briefly keep this
// response, reader and file handle together instead. No URL, partial-file
// stamp or resumable flag survives a lost connection or process restart.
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
      // A disconnect while the user is paused must not restart the job.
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
    // The producer checks the gate before yielding. This barrier also
    // acknowledges writes already handed to the filesystem.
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
