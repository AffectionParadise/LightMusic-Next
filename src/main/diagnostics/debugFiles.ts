import { appendFileSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { localDay, isoDay } from '../../core/listeningRange'
import type { Recording } from '../../shared/developer'

const maxBytes = 16 * 1024 * 1024
const maxBatch = 256
const day = () => isoDay(localDay())

// 文件仅在此处构造，拒用渲染进程提供的文件名。覆盖模式只在本次应用会话首次使用此流时生效。
export class DebugFile {
  readonly directory: string
  private extension: string
  private started = false
  private enabled = false
  private mode = ''
  private target = ''
  private bytes = 0
  private pending: string[] = []
  private pendingFile = ''
  private timer?: ReturnType<typeof setTimeout>
  problem: '' | 'write' | 'full' = ''
  skipped = 0

  constructor(root: string, type: Recording) {
    this.directory = join(root, 'logs', type)
    this.extension = type === 'runtime' ? '.log' : '.jsonl'
  }
  get path() {
    return join(this.directory, day() + this.extension)
  }
  configure(enabled: boolean, mode: string) {
    if (enabled === this.enabled && mode === this.mode) return
    this.flush()
    this.enabled = enabled
    this.mode = mode
    if (!enabled) {
      this.problem = ''
      this.target = ''
    }
  }
  private prepare(file: string) {
    if (this.target === file) return
    this.problem = ''
    mkdirSync(this.directory, { recursive: true })
    const truncate = this.mode === 'overwrite' && !this.started
    // 切换模式、跨午夜或开关采集均不截断文件，首条实际记录到达才创建。
    if (truncate) writeFileSync(file, '', { mode: 0o600 })
    else appendFileSync(file, '', { mode: 0o600 })
    this.started = true
    this.bytes = statSync(file).size
    this.target = file
    const limit = Date.parse(day()) - 6 * 86400000
    for (const name of readdirSync(this.directory)) {
      if (!/^\d{4}-\d\d-\d\d\.(log|jsonl)$/.test(name) || !name.endsWith(this.extension)) continue
      if (Date.parse(name.slice(0, 10)) < limit) {
        try {
          unlinkSync(join(this.directory, name))
        } catch {
          /* 查看器可能正占用文件。 */
        }
      }
    }
  }
  add(line: string) {
    if (!this.enabled) return
    const file = this.path
    if (this.pending.length && file !== this.pendingFile) this.flush()
    this.pendingFile = file
    if (this.pending.length >= maxBatch) {
      this.skipped++
      return
    }
    this.pending.push(line + '\n')
    this.timer ??= setTimeout(() => this.flush(), 1000)
  }
  flush() {
    clearTimeout(this.timer)
    this.timer = undefined
    if (!this.pending.length) return
    const lines = this.pending
    this.pending = []
    try {
      this.prepare(this.pendingFile)
      const chunk = lines.join('')
      const bytes = Buffer.byteLength(chunk)
      if (this.bytes + bytes > maxBytes) {
        this.skipped += lines.length
        this.problem = 'full'
        return
      }
      appendFileSync(this.target, chunk, { mode: 0o600 })
      this.bytes += bytes
      this.problem = ''
    } catch {
      this.skipped += lines.length
      this.problem = 'write'
      this.target = ''
    }
  }
}
