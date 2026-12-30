import { DownloadLinks } from './downloadLinks'
import type { WebContents } from 'electron'
import { executeDownload } from './executeDownload'
import { acceptsJob, canMatchDownload, type JobAction } from '../../shared/download'
import {
  canManage,
  inQueue,
  moveJobs,
  nextJob,
  type CenterRequest,
  type QueueRequest,
  type DownloadInfo
} from '../../shared/downloadCenter'
import type { Job, Local } from '../../shared/model'
import { deliveredLevel } from '../../shared/quality'
import type { Library } from '../library/library'
import { folderPath } from './directoryDownload'
import { DownloadFile } from './downloadFiles'
import { downloadProblem } from './downloadIssue'
import { queueDownloads } from './downloadPlan'
import type { DirectoryBatch } from './downloadPreview'
import type { PlaybackContext } from './downloadRecording'
import { recordsFile, verifyFile } from './downloadRecords'
import { LivePauses } from './livePauses'
import { removeDownloads } from './removal'
import { TransferCheckpoint } from './transferCheckpoint'
import { Bandwidth, freeSpace } from './transferPolicy'
import { inspectUpgradeQuality, maintainDownloads } from './downloadMaintenance'

export { embeddedText, lyricFile } from './downloadLyrics'

function taskKey(kind: Job['kind'], trackId: string) {
  return (kind || 'music') + ':' + trackId
}

export class Downloads {
  private publishing = new Set<string>()
  private playback = new WeakMap<Job, PlaybackContext>()
  private pausedMatches = new WeakMap<Job, Local>()
  running = new Map<string, AbortController>()
  private readonly live = new LivePauses(
    () => {
      this.pump()
      this.refresh()
    },
    (job) => {
      // 续传等待忙碌槽位期间即使过期也须保持排队。
      if (job.state === '等待中' && !job.startAt) job.startAt = Date.now()
      this.stopping.set(job.id, '已暂停')
      job.busy = true
      this.running.get(job.id)?.abort()
    }
  )
  private readonly links: DownloadLinks
  constructor(
    private lib: Library,
    private refresh: () => void,
    private current?: (track: Local) => PlaybackContext | undefined,
    private coverWindow?: () => WebContents | undefined,
    private onDrain?: () => void,
    private progress?: (job: Job) => void
  ) {
    this.links = new DownloadLinks(lib, refresh, this.removing, () => this.ended)
  }
  batch(action: JobAction, selected = this.lib.s.jobs.slice()) {
    const wanted = new Set(selected)
    const jobs = this.lib.s.jobs.filter((j) => wanted.has(j) && acceptsJob(j, action))
    if (action === 'remove') {
      const remove = new Set(jobs)
      this.lib.s.jobs = this.lib.s.jobs.filter((j) => !remove.has(j))
      for (const j of jobs) {
        delete this.lib.published[j.id]
        if (this.lib.resumeDir) void new TransferCheckpoint(this.lib.resumeDir, j.id).clear()
      }
    } else
      for (const j of jobs) {
        if (action === 'cancel') this.stop(j.id)
        else this.retry(j.id)
      }
  }
  private removing = new Set<Job>()
  async remove(selected: Job[]) {
    if (selected.some((job) => this.removing.has(job))) return ''
    for (const job of selected) this.removing.add(job)
    try {
      return await removeDownloads(this.lib, selected, (done, recordsOnly) => {
        if (recordsOnly && done.length) {
          const positions = new Map(this.lib.s.jobs.map((job, index) => [job, index]))
          this.undo = done.map((job) => ({
            job,
            path: this.lib.published[job.id],
            index: positions.get(job)!
          }))
          this.lib.s.downloadsUndo = done.length
        }
        this.batch('remove', done)
      })
    } finally {
      for (const job of selected) this.removing.delete(job)
    }
  }
  retryFailed() {
    this.batch('retry')
  }
  clearFinished() {
    this.batch('remove')
  }
  retry(jobId: string) {
    const job = this.lib.s.jobs.find((j) => j.id === jobId)
    if (job && (acceptsJob(job, 'retry') || job.state === '已跳过'))
      this.add(
        job.trackId || job.id,
        job.kind,
        job.matchOnly,
        this.playback.get(job),
        {
          attempts: job.attempts,
          addedAt: job.addedAt,
          batchName: job.batchName,
          batchId: job.batchId,
          subfolder: job.subfolder,
          requested: job.requested,
          elapsed: job.elapsed,
          upgradeOf: job.upgradeOf,
          previousQuality: job.previousQuality
        },
        job.id
      )
  }
  completed(jobId: string) {
    return this.links.completed(jobId)
  }
  relink(jobId?: string) {
    return this.links.relink(jobId)
  }
  reveal(jobId: string) {
    return this.links.reveal(jobId)
  }
  add(
    trackId: string,
    kind: 'lyrics' | 'music' | 'video' = 'music',
    matchOnly = false,
    retryContext?: PlaybackContext,
    options: DownloadInfo = {},
    retryId?: string,
    paused = false
  ) {
    if (this.ended) return
    const t = this.lib.data[trackId]
    if (t?.video && kind === 'lyrics') return
    if (kind !== 'lyrics') kind = t?.video ? 'video' : 'music'
    const baseId = kind === 'lyrics' ? 'lyric-' + trackId : trackId
    const previous = this.collecting
      ? this.collecting.byId.get(baseId)
      : this.lib.s.jobs.find((j) => j.id === baseId)
    const id =
      retryId ||
      (previous?.state === '已完成' || options.upgradeOf ? 'copy-' + crypto.randomUUID() : baseId)
    const queueKey = taskKey(kind, trackId)
    const existing =
      id === baseId
        ? previous
        : this.collecting
          ? this.collecting.byId.get(id)
          : this.lib.s.jobs.find((j) => j.id === id)
    if (
      !t?.remote ||
      (matchOnly && (kind !== 'music' || !canMatchDownload(t))) ||
      this.running.has(id) ||
      (existing && (existing.busy || this.removing.has(existing))) ||
      (this.collecting
        ? this.collecting.queued.has(queueKey)
        : this.lib.s.jobs.some(
            (j) => inQueue(j) && taskKey(j.kind, j.trackId || j.id) === queueKey
          ))
    )
      return
    delete this.lib.published[id]
    const s = this.lib.s
    const job: Job = {
      ...options,
      artist: t.artist,
      album: t.album,
      duration: t.duration,
      originalSource: t.source,
      addedAt: options.addedAt || Date.now(),
      requested:
        options.requested ??
        (kind === 'video'
          ? s.prefs.mvDownloadQuality
          : kind === 'music'
            ? s.prefs.downloadQuality
            : undefined),
      id,
      trackId,
      kind,
      actualSource: t.source,
      title: t.title,
      bytes: 0,
      total: 0,
      state: paused ? '已暂停' : '等待中'
    }
    if (matchOnly) job.matchOnly = true
    // 手动重试会创建新任务对象。只带回原任务的断点线索，地址、权限与文件版本仍由传输层复核。
    if (retryId && existing?.checkpointBytes && kind === 'music' && existing.requested === job.requested) {
      job.checkpointBytes = existing.checkpointBytes
      job.bytes = existing.checkpointBytes
      job.total = existing.total
      job.actualSource = existing.actualSource
      job.actualQuality = existing.actualQuality
    }
    const current = kind === 'music' && (this.current?.(t) ?? retryContext)
    if (current) this.playback.set(job, current)
    if (this.collecting) {
      this.collecting.queued.add(queueKey)
      this.collecting.added.set(id, job)
    } else {
      s.jobs = [job, ...s.jobs.filter((j) => j.id !== id)]
      this.pump()
    }
    return true
  }
  private readonly stopping = new Map<string, '已暂停' | '已取消'>()
  private wake?: ReturnType<typeof setTimeout>
  private readonly bandwidth = new Bandwidth(() => this.lib.s.prefs.downloadLimit)
  private undo?: { job: Job; path?: string; index: number }[]
  private ended = false
  private pendingCompletion = false
  private collecting?: { byId: Map<string, Job>; added: Map<string, Job>; queued: Set<string> }
  private collect(add: () => void) {
    const { jobs } = this.lib.s
    const added = new Map<string, Job>()
    this.collecting = {
      byId: new Map(jobs.map((j) => [j.id, j])),
      added,
      queued: new Set(jobs.filter(inQueue).map((j) => taskKey(j.kind, j.trackId || j.id)))
    }
    try {
      add()
    } finally {
      this.collecting = undefined
      if (added.size)
        this.lib.s.jobs = [...Array.from(added.values()).reverse(), ...jobs.filter((j) => !added.has(j.id))]
      this.pump()
    }
  }
  private tr(a: string, b: string) {
    return this.lib.s.prefs.language === 'en' ? b : a
  }
  shutdown() {
    this.ended = true
    clearTimeout(this.wake)
    for (const control of this.running.values()) control.abort()
  }
  restore() {
    if (!this.undo) return
    const jobs = this.lib.s.jobs
    const seen = new Set(jobs.map((j) => j.id))
    for (const { job, path, index } of this.undo) {
      if (seen.has(job.id)) continue
      if (path) this.lib.published[job.id] = path
      jobs.splice(index, 0, job)
    }
    this.undo = undefined
    delete this.lib.s.downloadsUndo
  }
  hold(jobs: Job[], cancel = false, schedule = false) {
    for (const j of jobs) {
      if (!canManage(j, cancel ? 'cancel' : 'pause')) continue
      delete j.startAt
      const state = cancel ? '已取消' : '已暂停'
      const control = this.running.get(j.id)
      if (control) {
        if (!cancel && !schedule && this.live.pause(j)) continue
        this.stopping.set(j.id, state)
        j.busy = true
        control.abort()
      } else {
        j.state = state
        if (cancel) {
          delete j.checkpointBytes
          delete j.restartReason
          j.finishedAt = Date.now()
          if (this.lib.resumeDir) void new TransferCheckpoint(this.lib.resumeDir, j.id).clear()
        }
      }
    }
    this.pump()
  }
  enqueue(c: QueueRequest, directory?: DirectoryBatch) {
    return queueDownloads(this.lib, c, directory, () => this.ended, ({ ids, paused, options }) => {
      this.collect(() => {
        for (const id of ids)
          this.add(id, c.lyrics ? 'lyrics' : 'music', false, undefined, options, undefined, paused)
      })
    })
  }
  private async refreshSpace(notify = false) {
    if (this.ended) return
    const changed = await this.lib.updateDownloadSpace(freeSpace, () => !this.ended)
    if (changed && notify && !this.ended) this.refresh()
  }
  async operations(c: CenterRequest) {
    if (this.ended) return ''
    const op = c.operation,
      ids = c.jobIds ? new Set(c.jobIds) : null
    const all = this.lib.s.jobs
    const jobs = all.filter((j) => (!ids || ids.has(j.id)) && !this.removing.has(j) && canManage(j, op))
    if (op === 'storage') {
      await this.refreshSpace()
      for (let i = 0; i < jobs.length && !this.ended; i += 12) {
        await Promise.all(
          jobs
            .slice(i, i + 12)
            .filter((j) => j.state === '已完成' && j.fileName && this.lib.published[j.id] && !j.busy)
            .map((j) => verifyFile(this.lib, j, false).catch(() => false))
        )
      }
      return ''
    }
    if (op === 'undo') {
      this.restore()
      return ''
    }
    if (['import', 'export', 'report'].includes(op))
      return recordsFile(this.lib, op as 'import' | 'export' | 'report', jobs)
    if (!jobs.length) return this.tr('没有适用的任务', 'No eligible downloads')
    if (op === 'pause') {
      this.hold(jobs)
      return ''
    }
    if (op === 'resume' || op === 'schedule' || op === 'unschedule') {
      if (op === 'schedule' && (!c.at || c.at <= Date.now()))
        return this.tr('请选择未来时间', 'Choose a future time')
      if (op === 'schedule')
        this.hold(
          jobs.filter((j) => j.state === '下载中'),
          false,
          true
        )
      for (const j of jobs) {
        if (!this.running.has(j.id) || this.live.waiting(j)) j.state = '等待中'
        j.startAt = op === 'schedule' ? c.at : undefined
      }
      this.pump()
      return ''
    }
    if (op === 'first' || op === 'up' || op === 'down' || op === 'move') {
      moveJobs(all, jobs, op, c.target)
      return ''
    }
    if (op === 'upgrade' || op === 'redownload') {
      if (op === 'upgrade')
        await inspectUpgradeQuality(this.lib, jobs, (j) => this.ended || this.removing.has(j) || !this.lib.s.jobs.includes(j))
      if (this.ended) return ''
      let n = 0
      const current = new Set(this.lib.s.jobs)
      this.collect(() => {
        for (const j of jobs) {
          const key = j.trackId || j.id
          if (!this.lib.data[key]?.remote || j.busy || this.removing.has(j) || !current.has(j)) continue
          if (op === 'upgrade' && !deliveredLevel(j.actualQuality)) continue
          if (
            this.add(
              key,
              j.kind,
              false,
              undefined,
              op === 'upgrade'
                ? { subfolder: j.subfolder, upgradeOf: j.id, previousQuality: j.actualQuality, requested: 'master' }
                : { subfolder: j.subfolder }
            )
          )
            n++
        }
      })
      if (!n && op === 'upgrade' && jobs.every((j) => !deliveredLevel(j.actualQuality)))
        return this.tr(
          '无法确认原文件的音质，请先检查文件',
          'Original quality unknown. Check the file first.'
        )
      return this.tr('已加入队列 ', 'Queued ') + n + ' / ' + jobs.length
    }
    return maintainDownloads(this.lib, op, jobs, {
      skip: (job) => this.ended || this.removing.has(job),
      refresh: this.refresh,
      coverWindow: this.coverWindow
    })
  }
  stop(id: string) {
    const j = this.lib.s.jobs.find((j) => j.id === id)
    if (j?.state === '等待中') j.state = '中断'
    this.running.get(id)?.abort()
  }
  pump() {
    if (this.ended || this.collecting) return
    clearTimeout(this.wake)
    const jobs = this.lib.s.jobs
    const now = Date.now()
    while (this.running.size - this.live.count < this.lib.s.prefs.concurrency) {
      const job = nextJob(jobs, now)
      if (!job) break
      if (!this.live.resume(job)) this.start(job)
    }
    let at = Infinity
    for (const j of jobs)
      if (j.state === '等待中' && j.startAt && j.startAt > now) at = Math.min(at, j.startAt)
    if (at !== Infinity) {
      this.wake = setTimeout(
        () => {
          this.pump()
          this.refresh()
        },
        Math.min(2147483647, Math.max(1, at - Date.now()))
      )
      this.wake.unref()
    }
    if (this.pendingCompletion && !this.running.size && !jobs.some(inQueue)) {
      this.pendingCompletion = false
      this.onDrain?.()
    }
  }
  private start(job: Job) {
    const control = new AbortController()
    this.running.set(job.id, control)
    job.state = '下载中'
    delete job.reason
    delete job.resumedBytes
    delete job.issue
    delete job.tagWarning
    delete job.lyricWarning
    delete job.embeddedLyrics
    job.phase = 'resolve'
    job.startedAt = Date.now()
    job.attempts = (job.attempts || 0) + 1
    delete job.startAt
    const began = performance.now()
    const t = this.lib.data[job.trackId || job.id],
      root = (job.kind === 'video' && this.lib.videoFolder) || this.lib.folder,
      dir = folderPath(root, job.subfolder)
    const file = new DownloadFile(dir)
    executeDownload(
      this.lib,
      {
        job,
        file,
        prefs: this.lib.s.prefs,
        signal: control.signal,
        resumeDir: this.lib.resumeDir,
        bandwidth: this.bandwidth,
        live: this.live,
        refresh: (progressOnly) => {
          if (control.signal.aborted || this.running.get(job.id) !== control || this.ended) return
          if (progressOnly && this.progress) this.progress(job)
          else this.refresh()
        }
      },
      {
        root, dir, track: t, pausedMatches: this.pausedMatches, playback: this.playback.get(job),
        publishing: this.publishing, coverWindow: this.coverWindow
      }
    )
      .then(() => {
        if (job.state === '已完成') this.pendingCompletion = true
      })
      .catch((e) => {
        const problem = control.signal.aborted ? undefined : downloadProblem(job, e, this.lib.s.prefs.language === 'en')
        if (problem) job.reason = problem.reason
        if (job.fileName && this.lib.published[job.id]) {
          job.state = '已完成'
          job.lyricWarning = true
        } else if (control.signal.aborted) job.state = this.stopping.get(job.id) || '中断'
        else {
          job.state = '失败'
          job.issue = problem?.issue
        }
      })
      .finally(async () => {
        if (job.state !== '已暂停') this.pausedMatches.delete(job)
        await file.clear().catch(() => {})
        if (job.state === '已取消') {
          delete job.checkpointBytes
          delete job.restartReason
        }
        if (job.state === '已取消' && this.lib.resumeDir)
          await new TransferCheckpoint(this.lib.resumeDir, job.id).clear()
        if (job.state === '已暂停' && job.startAt) job.state = '等待中'
        this.stopping.delete(job.id)
        delete job.phase
        delete job.busy
        job.elapsed = (job.elapsed || 0) + Math.round(performance.now() - began)
        if (!inQueue(job)) job.finishedAt = Date.now()
        // 这里只更新容量显示。发布后立刻交还槽位，下载前的空间预留仍由传输负责。
        if (job.state === '已完成') void this.refreshSpace(true)
        this.running.delete(job.id)
        this.pump()
        if (!this.ended) this.refresh()
      })
  }
}
