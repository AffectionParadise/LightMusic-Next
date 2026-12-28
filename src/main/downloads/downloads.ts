import { realpath } from 'node:fs/promises'
import { join, basename, extname } from 'node:path'
import { dialog, shell, type WebContents } from 'electron'
import type { SourceLyrics } from '../../services/lyrics/sourceLyrics'
import { lyrics } from '../../services/online'
import { acceptsJob, canMatchDownload, downloadName, extensions, type JobAction } from '../../shared/download'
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
import { lyricSources } from '../../shared/sources'
import { ask } from '../decision'
import type { Library } from '../library/library'
import { checkFolder, folderName, folderPath } from './directoryDownload'
import { optionalAsset } from './downloadBody'
import { DownloadFile, downloadStem } from './downloadFiles'
import { downloadProblem } from './downloadIssue'
import { downloadSidecar, embeddedText, lyricFile, publishLyrics } from './downloadLyrics'
import { previewDownloads, type DirectoryBatch } from './downloadPreview'
import { downloadRecording, type PlaybackContext } from './downloadRecording'
import { flagDuplicates, recordsFile, repairFile, verifyFile } from './downloadRecords'
import { tagDownload } from './downloadTags'
import { LivePauses } from './livePauses'
import { verifiedSize, removeDownloads } from './removal'
import { TransferCheckpoint } from './transferCheckpoint'
import {
  applyMeasuredRate,
  Bandwidth,
  betterQuality,
  checksum,
  freeSpace,
  readFormat,
  reserveSpace
} from './transferPolicy'

export { embeddedText, lyricFile }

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
  constructor(
    private lib: Library,
    private refresh: () => void,
    private current?: (track: Local) => PlaybackContext | undefined,
    private coverWindow?: () => WebContents | undefined,
    private onDrain?: () => void,
    private progress?: (job: Job) => void
  ) {}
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
  async completed(jobId: string) {
    const j = this.lib.s.jobs.find((j) => j.id === jobId)
    const path = this.lib.published[jobId]
    if (
      j?.state !== '已完成' ||
      typeof path !== 'string' ||
      !j.fileName ||
      basename(path) !== j.fileName ||
      !(await verifyFile(this.lib, j, false))
    )
      return
    if (this.lib.published[jobId] !== path || !this.lib.s.jobs.includes(j)) return
    return path
  }
  async relink(jobId?: string) {
    const en = this.lib.s.prefs.language === 'en'
    const folder = jobId === undefined
    const jobs = this.lib.s.jobs.filter(
      (j) => j.state === '已完成' && (folder ? Boolean(j.fileName || j.previousName) : jobId === j.id)
    )
    if (!jobs.length) return ''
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
    if (answer.canceled || !chosen) return ''
    const root = folder ? await realpath(chosen).catch(() => '') : chosen
    if (!root) return en ? 'Folder unavailable' : '目录不可用'
    let count = 0
    for (const job of jobs) {
      const before = this.lib.published[job.id]
      const name = downloadName(job.fileName || job.previousName || '')
      if (folder && (!name || (before && job.integrity !== 'changed' && (await verifiedSize(before, job)))))
        continue
      const path = folder ? join(root, name!) : chosen
      const size = await verifiedSize(path, job)
      if (!size) continue
      if (job.state !== '已完成' || !this.lib.s.jobs.includes(job) || before !== this.lib.published[job.id])
        continue
      if (job.digest && (await checksum(path).catch(() => undefined)) !== job.digest) continue
      if (job.busy || before !== this.lib.published[job.id] || !this.lib.s.jobs.includes(job)) continue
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
  async reveal(jobId: string) {
    const path = await this.completed(jobId)
    if (!path)
      return this.lib.s.prefs.language === 'en' ? 'Download moved or missing' : '下载文件已移走或不可用'
    shell.showItemInFolder(path)
    return ''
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
    const queueKey = kind + ':' + trackId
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
            (j) => (j.trackId || j.id) === trackId && (j.kind || 'music') === kind && inQueue(j)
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
      queued: new Set(jobs.filter(inQueue).map((j) => (j.kind || 'music') + ':' + (j.trackId || j.id)))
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
  async enqueue(c: QueueRequest, directory?: DirectoryBatch) {
    const lookup = (id: string) => directory?.tracks.get(id) ?? this.lib.data[id]
    const subfolder = directory?.separate && c.name ? folderName(c.name) : undefined
    let ids = [...new Set(c.ids)].filter((id) => lookup(id)?.remote && !(c.lyrics && lookup(id).video))
    if (!ids.length) return ''
    let paused = false
    if (c.preview || this.lib.s.prefs.downloadPreview) {
      const preview = await previewDownloads(this.lib, c, ids, subfolder, directory)
      if (typeof preview === 'string') return preview
      const problem = preview.validate()
      if (problem) return problem
      ids = preview.ids
      paused = preview.paused
    }
    directory?.publish(ids)
    if (ids.some((id) => !this.lib.data[id]?.remote))
      return this.tr('曲目已更改，请重新确认', 'Tracks changed. Review and try again.')
    const album = this.lib.data[ids[0]].album
    const batch =
      ids.length > 1 || directory
        ? {
            batchId: crypto.randomUUID(),
            batchName:
              c.name ||
              (album && ids.every((id) => this.lib.data[id].album === album)
                ? album
                : this.tr('批量下载', 'Batch download'))
          }
        : {}
    this.collect(() => {
      for (const id of ids)
        this.add(
          id,
          c.lyrics ? 'lyrics' : 'music',
          false,
          undefined,
          { ...batch, subfolder, startAt: paused ? undefined : c.at },
          undefined,
          paused
        )
    })
    return ''
  }
  async operations(c: CenterRequest) {
    const op = c.operation,
      ids = c.jobIds ? new Set(c.jobIds) : null
    const all = this.lib.s.jobs
    const jobs = all.filter((j) => (!ids || ids.has(j.id)) && !this.removing.has(j) && canManage(j, op))
    if (op === 'storage') {
      this.lib.s.downloadFree = await freeSpace(this.lib.folder)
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
      if (op === 'upgrade') {
        for (const j of jobs) {
          if (deliveredLevel(j.actualQuality) || j.busy || this.removing.has(j)) continue
          applyMeasuredRate(j)
          if (!deliveredLevel(j.actualQuality) && this.lib.published[j.id]) {
            j.busy = true
            try {
              await verifyFile(this.lib, j)
            } catch {
              j.integrity = 'changed'
            } finally {
              delete j.busy
            }
          }
        }
      }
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
    if (op === 'details') {
      const j = jobs[0],
        path = this.lib.published[j.id]
      if (!path) return ''
      await ask({
        kind: 'audio',
        title: j.title,
        description: this.tr('文件位置', 'File locations'),
        items: [
          path,
          ...[...(j.lyricFiles || []), ...(j.coverFile ? [j.coverFile] : [])].map(
            (r) => path.slice(0, -extname(path).length) + '.' + r.suffix
          )
        ].map((file) => ({ title: basename(file), detail: file }))
      })
      return ''
    }
    if (op === 'repairCover' || op === 'repairTags') {
      if (
        (await ask({
          kind: 'edit',
          title:
            op === 'repairCover'
              ? this.tr('更新内嵌封面？', 'Update embedded artwork?')
              : this.tr('重新写入标签？', 'Rewrite tags?'),
          description: this.tr(
            '用歌曲信息更新本地文件。跳过播放中、共享和已变化的文件。',
            'Update files using track information. Playing, shared and changed files are skipped.'
          ),
          items: jobs.map((j) => ({ title: j.title, detail: j.fileName })),
          confirm: this.tr('更新', 'Update')
        })) !== 'confirm'
      )
        return ''
    }
    let n = 0
    for (const j of jobs) {
      if (this.ended || !this.lib.s.jobs.includes(j) || j.busy || this.removing.has(j)) continue
      j.busy = true
      if (j === jobs[0] || jobs.length < 10) this.refresh()
      try {
        if (op === 'verify' || op === 'duplicates') {
          if (await verifyFile(this.lib, j)) n++
        } else if (op === 'repairLyrics') {
          const track = this.lib.data[j.trackId || j.id],
            file = this.lib.published[j.id]
          if (!track?.remote || !file || !(await verifyFile(this.lib, j))) continue
          const signal = AbortSignal.timeout(15000)
          const source = await optionalAsset(signal, 15000, (s) => lyrics(track, s))
          if (!source || !(await verifiedSize(file, j)) || this.lib.published[j.id] !== file) continue
          const before = new Set(j.lyricFiles),
            stem = file.slice(0, -extname(file).length)
          await publishLyrics(j, stem, source, this.lib.s.prefs, signal, 'repair')
          if (j.lyricFiles?.some((receipt) => !before.has(receipt))) {
            delete j.lyricWarning
            n++
          }
        } else if (op === 'repairTags' || op === 'repairCover' || op === 'saveCover') {
          if (await repairFile(this.lib, j, op, this.coverWindow?.())) n++
        }
      } catch {
        if (op === 'verify' || op === 'duplicates') j.integrity = 'changed'
      } finally {
        delete j.busy
      }
    }
    if (op === 'duplicates')
      return this.tr('可能重复的文件 ', 'Possible duplicates ') + flagDuplicates(jobs)
    return this.tr('成功处理 ', 'Processed ') + n + ' / ' + jobs.length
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
    const temp = file.path
    const run = async () => {
      if (!t?.remote) throw Error('missing recording')
      await checkFolder(root, job.subfolder, true)
      await reserveSpace(dir, 0, this.lib.s.prefs.downloadReserve)
      control.signal.throwIfAborted()
      let ext = '.mp3',
        recording = t
      let source: SourceLyrics | undefined
      let embedded: Local | undefined
      if (job.kind === 'lyrics') {
        source = await lyrics(t, control.signal)
        if (!source) throw Error()
        const { bytes, format } = lyricFile(source, this.lib.s.prefs.verbatimTimeline)
        ext = '.' + format
        await file.write(bytes, control.signal)
        job.bytes = job.total = bytes.length
      } else {
        const original =
          job.upgradeOf &&
          this.lib.s.jobs.find(
            (j) =>
              j.id === job.upgradeOf &&
              (j.trackId || j.id) === t.id &&
              j.state === '已完成' &&
              j.integrity === 'ok'
          )
        const result = await downloadRecording(
          t,
          {
            job,
            file,
            prefs: this.lib.s.prefs,
            signal: control.signal,
            resumeDir: this.lib.resumeDir,
            bandwidth: this.bandwidth,
            live: this.live,
            refresh: (progressOnly) => {
              if (control.signal.aborted || this.running.get(job.id) !== control) return
              if (progressOnly && this.progress) this.progress(job)
              else this.refresh()
            }
          },
          this.pausedMatches,
          this.playback.get(job),
          original || undefined
        )
        ext = result.ext
        recording = result.recording
        embedded = result.embedded
      }
      const audio = !recording.video && job.kind !== 'video' && job.kind !== 'lyrics'
      const { downloadLyrics, embedLyrics, downloadSwitchAudioOnly, downloadLyricTracks } = this.lib.s.prefs
      const preferOriginal = downloadSwitchAudioOnly && (t.source !== recording.source || t.id !== recording.id)
      const lyricCandidates =
        audio && (downloadLyrics || embedLyrics)
          ? (preferOriginal ? [t, recording] : [recording]).filter((item) =>
              lyricSources.includes(item.source || '')
            )
          : []
      let fetched: SourceLyrics | undefined
      if (audio || (job.kind === 'video' && ext === '.mp4')) {
        if (audio && job.upgradeOf && !betterQuality(job.previousQuality, job.actualQuality)) {
          job.state = '已跳过'
          job.reason = this.tr(
            '未取得更高音质，已保留原文件',
            'No higher quality found. Original retained.'
          )
          return
        }
        if (audio && embedLyrics && lyricCandidates.length) {
          job.phase = 'lyrics'
          this.refresh()
          fetched = await downloadSidecar(lyricCandidates, control.signal, downloadLyrics && downloadLyricTracks)
          control.signal.throwIfAborted()
        }
        job.phase = 'tags'
        this.refresh()
        // 论坛可能直接提供内嵌目录文件，即使缺少专辑或封面也要保留帖子身份供取词。
        const details =
          recording === t && this.lib.s.prefs.downloadSwitchAudioOnly && embedded?.source === job.actualSource
            ? embedded
            : recording
        const lyric = audio && embedLyrics ? { text: embeddedText(fetched), written: false } : undefined
        const size = await tagDownload(temp, ext, t, control.signal, details, this.coverWindow?.(), 'all', lyric)
        if (lyric) job.embeddedLyrics = lyric.written
        // 播放、重新关联和移除都按发布时的文件大小核验。
        if (size !== undefined) job.bytes = job.total = size
        else job.tagWarning = true
      }
      job.phase = 'verify'
      await readFormat(job, temp)
      job.digest = await checksum(temp, control.signal)
      job.verifiedAt = Date.now()
      job.integrity = 'ok'
      const { downloadPattern } = this.lib.s.prefs
      const duplicate = job.upgradeOf ? 'rename' : this.lib.s.prefs.duplicate
      job.phase = 'publish'
      const target = await file.publishNamed(
        {
          base: downloadStem(downloadPattern, t),
          ext,
          duplicate,
          en: this.lib.s.prefs.language === 'en',
          withLyrics: downloadLyrics && lyricCandidates.length > 0,
          preferOriginal,
          publishing: this.publishing
        },
        control.signal
      )
      if (!target) {
        job.state = '已跳过'
        return
      }
      job.fileName = basename(target + ext)
      job.format = ext.slice(1)
      this.lib.published[job.id] = target + ext
      if (downloadLyrics && lyricCandidates.length) {
        // 媒体文件已提交，可选来源即使忽略取消也不得让队列一直停在 100%。
        job.phase = 'lyrics'
        this.refresh()
        const side = embedLyrics
          ? fetched
          : await downloadSidecar(lyricCandidates, control.signal, downloadLyricTracks)
        if (side) await publishLyrics(job, target, side, this.lib.s.prefs, control.signal, 'download')
        else job.lyricWarning = true
      } else if (source) {
        await publishLyrics(job, target, source, this.lib.s.prefs, control.signal, 'companions')
      }
      job.state = '已完成'
      this.pendingCompletion = true
    }
    run()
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
        if (job.state === '已完成') this.lib.s.downloadFree = await freeSpace(this.lib.folder)
        this.running.delete(job.id)
        this.pump()
        this.refresh()
      })
  }
}
