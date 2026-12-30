import type { WebContents } from 'electron'
import { canManage, moveJobs, type CenterRequest, type DownloadInfo } from '../../shared/downloadCenter'
import type { Job } from '../../shared/model'
import { deliveredLevel } from '../../shared/quality'
import type { Library } from '../library/library'
import { recordsFile, verifyFile } from './downloadRecords'
import { inspectUpgradeQuality, maintainDownloads } from './downloadMaintenance'

type CenterActions = {
  closed: () => boolean
  removing: ReadonlySet<Job>
  refreshSpace: () => Promise<void>
  restore: () => void
  hold: (jobs: Job[]) => void
  resume: (jobs: Job[], at?: number) => void
  collect: (add: () => void) => void
  add: (key: string, kind: Job['kind'], options: DownloadInfo) => boolean | undefined
  refresh: () => void
  coverWindow?: () => WebContents | undefined
}

// 入口只解释用户的选区与操作。读盘结束后重新核对任务对象，避免同编号重试继承旧选择。
export async function runDownloadCenter(lib: Library, c: CenterRequest, actions: CenterActions) {
  const tr = (zh: string, en: string) => lib.s.prefs.language === 'en' ? en : zh
  const skip = (job: Job) => actions.closed() || actions.removing.has(job)
  if (actions.closed()) return ''
  const op = c.operation,
    ids = c.jobIds ? new Set(c.jobIds) : null
  const all = lib.s.jobs
  const jobs = all.filter((j) => (!ids || ids.has(j.id)) && !skip(j) && canManage(j, op))
  if (op === 'storage') {
    await actions.refreshSpace()
    for (let i = 0; i < jobs.length && !actions.closed(); i += 12) {
      await Promise.all(
        jobs
          .slice(i, i + 12)
          .filter((j) => !skip(j) && lib.s.jobs.includes(j) && j.state === '已完成' && j.fileName && lib.published[j.id] && !j.busy)
          .map((j) => verifyFile(lib, j, false).catch(() => false))
      )
    }
    return ''
  }
  if (op === 'undo') {
    actions.restore()
    return ''
  }
  if (op === 'import' || op === 'export' || op === 'report') return recordsFile(lib, op, jobs)
  if (!jobs.length) return tr('没有适用的任务', 'No eligible downloads')
  if (op === 'pause') {
    actions.hold(jobs)
    return ''
  }
  if (op === 'resume' || op === 'schedule' || op === 'unschedule') {
    if (op === 'schedule' && (!c.at || c.at <= Date.now()))
      return tr('请选择未来时间', 'Choose a future time')
    actions.resume(jobs, op === 'schedule' ? c.at : undefined)
    return ''
  }
  if (op === 'first' || op === 'up' || op === 'down' || op === 'move') {
    moveJobs(all, jobs, op, c.target)
    return ''
  }
  if (op === 'upgrade' || op === 'redownload') {
    if (op === 'upgrade')
      await inspectUpgradeQuality(lib, jobs, (j) => skip(j) || !lib.s.jobs.includes(j))
    if (actions.closed()) return ''
    let n = 0
    const current = new Set(lib.s.jobs)
    actions.collect(() => {
      for (const j of jobs) {
        const key = j.trackId || j.id
        if (!lib.data[key]?.remote || !current.has(j) || skip(j) || !canManage(j, op)) continue
        if (op === 'upgrade' && !deliveredLevel(j.actualQuality)) continue
        if (
          actions.add(
            key,
            j.kind,
            op === 'upgrade'
              ? { subfolder: j.subfolder, upgradeOf: j.id, previousQuality: j.actualQuality, requested: 'master' }
              : { subfolder: j.subfolder }
          )
        )
          n++
      }
    })
    if (!n && op === 'upgrade' && jobs.every((j) => !deliveredLevel(j.actualQuality)))
      return tr(
        '无法确认原文件的音质，请先检查文件',
        'Original quality unknown. Check the file first.'
      )
    return tr('已加入队列 ', 'Queued ') + n + ' / ' + jobs.length
  }
  return maintainDownloads(lib, op, jobs, {
    skip,
    refresh: actions.refresh,
    coverWindow: actions.coverWindow
  })
}
