import { closeSync, openSync, writeSync } from 'node:fs'
import { dialog, type BrowserWindow } from 'electron'
import { sourceAdapter } from '../../services/sources/registry'
import { fmId, type FmRecording } from '../../shared/ximalaya'

export class FmRecorder {
  private job?: AbortController
  private fd?: number
  private selecting = false
  private status?: FmRecording

  constructor(private publish: (state: FmRecording | undefined) => void) {}

  private update(patch: Partial<FmRecording>) {
    if (!this.status) return
    this.status = { ...this.status, ...patch }
    this.publish(this.status)
  }

  async start(main: BrowserWindow, key: string, title: string, en: boolean) {
    if (this.job || this.selecting) return
    const capture = sourceAdapter('XM')?.capture
    if (!capture || !fmId.test(key)) throw Error('source')
    this.selecting = true
    try {
      const name = 'FM-' + key.slice(3) + '-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
      const { filePath, canceled } = await dialog.showSaveDialog(main, {
        title: en ? 'Record live FM to a new file' : '录制直播到新文件',
        defaultPath: name + '.aac',
        filters: [{ name: 'AAC', extensions: ['aac'] }]
      })
      if (canceled || !filePath || main.isDestroyed()) return
      if (!/\.aac$/i.test(filePath)) throw Error('extension')
      const job = (this.job = new AbortController())
      this.status = { key, title, phase: 'starting', seconds: 0, missed: 0 }
      this.publish(this.status)
      void this.write(job, filePath, capture(key, job.signal))
    } finally {
      this.selecting = false
    }
  }

  private async write(
    job: AbortController,
    path: string,
    parts: AsyncIterable<{ data: Buffer; seconds: number; missed: number } | null>
  ) {
    try {
      for await (const part of parts) {
        if (job !== this.job || !this.status) return
        if (!part) {
          this.update({ phase: 'retry' })
          continue
        }
        // Exclusive creation on the first verified segment. No empty file
        // when cancelled during connection and never truncate another file.
        this.fd ??= openSync(path, 'wx', 0o600)
        let n = 0
        while (n < part.data.length) {
          const wrote = writeSync(this.fd, part.data, n, part.data.length - n)
          if (!wrote) throw Error('disk')
          n += wrote
        }
        this.update({
          phase: 'active',
          seconds: this.status.seconds + part.seconds,
          missed: this.status.missed + part.missed
        })
      }
    } catch {
      if (this.job === job) this.stop(true)
    }
  }

  stop(failed = false) {
    if (!this.job) return
    this.job.abort()
    this.job = undefined
    if (this.fd != null) {
      try {
        closeSync(this.fd)
      } catch {
        failed = true
      }
      this.fd = undefined
    }
    this.update({ phase: failed ? 'failed' : this.status?.seconds ? 'saved' : 'cancelled' })
  }
}
