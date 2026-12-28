import type { DownloadBatch, Job } from '../../shared/model'
import { costs } from '../diagnostics/performance'

// 同一 webContents 的状态和进度按序经 IPC 传递，新权威状态使此前所有排队采样失效。
export class DownloadProgress {
  private timer?: NodeJS.Timeout
  private pending = new Map<string, Job>()
  private sequence = 0
  private revision = 0
  constructor(private readonly send: (batch: DownloadBatch) => void) {}

  reset() {
    clearTimeout(this.timer)
    this.timer = undefined
    this.pending.clear()
    return ++this.revision
  }

  update(job: Job) {
    costs?.count('download.samples')
    this.pending.set(job.id, job)
    this.timer ??= setTimeout(() => {
      this.timer = undefined
      const updates: DownloadBatch['updates'] = []
      for (const { id, phase, state, bytes, total, speed } of this.pending.values()) {
        if (phase === 'transfer' && state === '下载中') updates.push({ id, bytes, total, speed })
      }
      this.pending.clear()
      if (updates.length) {
        costs?.count('download.batches')
        this.send({ revision: this.revision, sequence: ++this.sequence, updates })
      }
    }, 250)
  }
}
