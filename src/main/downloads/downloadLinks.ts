import { verifyFile } from './downloadRecords'
import { dialog, shell } from 'electron'
import { realpath } from 'node:fs/promises'
import { join, basename, extname } from 'node:path'
import type { Job } from '../../shared/model'
import { downloadName, extensions } from '../../shared/download'
import type { Library } from '../library/library'
import { fileIdentity } from '../library/fileIdentity'
import { verifiedSize } from './removal'
import { checksum } from './downloadInspection'

export class DownloadLinks {
  private readonly latest = new WeakMap<Job, symbol>()
  constructor(
    private lib: Library,
    private refresh: () => void,
    private removing: ReadonlySet<Job>,
    private closed: () => boolean
  ) {}
  async completed(jobId: string) {
    const j = this.lib.s.jobs.find((j) => j.id === jobId)
    const path = this.lib.published[jobId]
    if (
      this.closed() ||
      j?.state !== '已完成' ||
      typeof path !== 'string' ||
      !j.fileName ||
      basename(path) !== j.fileName ||
      !(await verifyFile(this.lib, j, false))
    )
      return
    if (this.closed() || this.lib.published[jobId] !== path || !this.lib.s.jobs.includes(j)) return
    return path
  }
  async reveal(jobId: string) {
    const path = await this.completed(jobId)
    if (!path)
      return this.lib.s.prefs.language === 'en' ? 'Download moved or missing' : '下载文件已移走或不可用'
    shell.showItemInFolder(path)
    return ''
  }
  async relink(jobId?: string) {
    const en = this.lib.s.prefs.language === 'en'
    const folder = jobId === undefined
    const jobs = this.lib.s.jobs.filter(
      (j) => j.state === '已完成' && (folder ? Boolean(j.fileName || j.previousName) : jobId === j.id)
    )
    if (this.closed() || !jobs.length) return ''
    // 在对话框打开前登记，单项和整批请求只互相作废重叠的任务。
    const request = Symbol()
    const pending = jobs.map((job) => {
      this.latest.set(job, request)
      return { job, before: this.lib.published[job.id], name: job.fileName, digest: job.digest }
    })
    const answer = await dialog.showOpenDialog(
      folder
        ? {
            title: en ? 'Find missing downloads by name' : '按文件名关联缺失的下载文件',
            properties: ['openDirectory']
          }
        : {
            title: en ? 'Relink file' : '关联下载文件',
            properties: ['openFile'],
            filters: [{ name: jobs[0].title, extensions: extensions(jobs[0].kind) }]
          }
    )
    const chosen = answer.filePaths[0]
    if (this.closed() || answer.canceled || !chosen) return ''
    const root = folder ? await realpath(chosen).catch(() => '') : chosen
    if (!root) return en ? 'Folder unavailable' : '目录不可用'
    let count = 0
    for (const { job, before, name: originalName, digest } of pending) {
      if (this.closed()) return ''
      const current = () =>
        !this.closed() && this.latest.get(job) === request && job.state === '已完成' &&
        !job.busy && !this.removing.has(job) && this.lib.published[job.id] === before &&
        job.fileName === originalName && job.digest === digest && this.lib.s.jobs.includes(job)
      if (!current()) continue
      const name = downloadName(job.fileName || job.previousName || '')
      if (folder && (!name || (before && job.integrity !== 'changed' && (await verifiedSize(before, job)))))
        continue
      const path = folder ? join(root, name!) : chosen
      const size = await verifiedSize(path, job)
      if (!size || !current()) continue
      if (digest) {
        const first = await fileIdentity(path).catch(() => undefined)
        if (!first || first.bytes !== size || (await checksum(path).catch(() => undefined)) !== digest) continue
        if ((await fileIdentity(path).catch(() => undefined))?.identity !== first.identity) continue
      }
      if (!current()) continue
      this.lib.published[job.id] = path
      if (!job.bytes && !job.total) job.bytes = job.total = size
      job.integrity = job.digest ? 'ok' : 'unchecked'
      job.verifiedAt = Date.now()
      job.fileName = basename(path)
      job.format = extname(path).slice(1).toLowerCase()
      count++
    }
    if (count) this.refresh()
    if (folder) return en ? 'Relinked ' + count + ' files' : '已关联 ' + count + ' 个下载文件'
    return count
      ? en
        ? 'File linked'
        : '已关联下载文件'
      : en
        ? 'Check file type and size'
        : '文件不可用，请核对格式和大小'
  }
}
