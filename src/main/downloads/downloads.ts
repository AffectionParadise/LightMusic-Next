import {
  canManage,
  inQueue,
  moveJobs,
  nextJob,
  type CenterRequest,
  type QueueRequest,
  type DownloadInfo
} from '../../shared/downloadCenter'
import { deliveredLevel, qualityName, type AudioLevel } from '../../shared/quality'
import {
  applyMeasuredRate,
  Bandwidth,
  betterQuality,
  checksum,
  freeSpace,
  readFormat,
  reserveSpace
} from './transferPolicy'
import { pathKey } from '../library/fileIdentity'
import { checkFolder, folderName, folderPath } from './directoryDownload'
import { flagDuplicates, recordsFile, repairFile, verifyFile } from './downloadRecords'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { saveBiliMovie } from './biliMovie'
import { saveQiMovie } from './qiMovie'
import { lyricSources } from '../../shared/sources'
import { LivePauses } from './livePauses'
import { TransferCheckpoint, checkpointProblem } from './transferCheckpoint'
import { downloadBody, optionalAsset } from './downloadBody'
import { tagLength } from '../../shared/tags'
import { tagDownload } from './downloadTags'
import { supplementLyrics } from './supplementLyrics'
import { dialog, shell, type WebContents } from 'electron'
import type { Job, Local, Prefs } from '../../shared/model'
import { improveDownload, missedPlayback, type DownloadUpgrade } from './downloadUpgrade'
import { rankSources, sameRecording } from '../../core/match'
import { sourceManifest } from '../../shared/sources'
import { downloadReference } from '../../services/media/downloadReference'
import {
  acceptsJob,
  canMatchDownload,
  describeBytes,
  downloadName,
  extensions,
  type JobAction
} from '../../shared/download'
import { fileStem } from '../../core/naming'
import type { SourceLyrics, LyricAsset } from '../../services/lyrics/sourceLyrics'
import { verifiedSize, removeDownloads } from './removal'
import { ask } from '../decision'
import { constants, createWriteStream } from 'node:fs'
import { link, unlink, open, copyFile, realpath, readdir } from 'node:fs/promises'
import { join, basename, dirname, extname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { EmptyMediaLink, NotAvailable } from '../../services/media/mediaSources'
import {
  continueDownload,
  expectedDuration,
  deliveredSource,
  qualityLabel,
  stream,
  lyrics,
  alternativeBatches,
  mediaIssue
} from '../../services/online'
import type { Library } from '../library/library'
async function publish(temp: string, target: string) {
  try {
    await link(temp, target)
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    // 可移动介质和受限文件系统可能不允许硬链接。
    if (!code || !['EPERM', 'ENOSYS', 'EACCES', 'ENOTSUP', 'EXDEV', 'EINVAL', 'UNKNOWN'].includes(code))
      throw e
    await copyFile(temp, target, constants.COPYFILE_EXCL)
  }
}
async function writeNew(path: string, text: Buffer, signal: AbortSignal, owned: () => void) {
  const handle = await open(path, 'wx')
  owned()
  try {
    await handle.writeFile(text, { signal })
  } finally {
    await handle.close()
  }
}

// 沿用自动改名后的最终音频或歌词主文件名。伴随文件失败或取消时不得替换已有文件。
async function publishSidecar(
  job: Job,
  dir: string,
  stem: string,
  asset: LyricAsset,
  signal: AbortSignal,
  track?: 'trans' | 'roma'
) {
  const part = join(dir, crypto.randomUUID() + '.part')
  let owned = false
  try {
    signal.throwIfAborted()
    await writeNew(part, asset.bytes, signal, () => {
      owned = true
    })
    signal.throwIfAborted()
    const suffix = track ? track + '.' + asset.format : asset.format
    await publish(part, stem + '.' + suffix)
    // 独占发布失败时，已存在的文件不属于本次任务。
    job.lyricFiles ??= []
    job.lyricFiles = job.lyricFiles.filter((r) => r.suffix !== suffix)
    job.lyricFiles.push({
      suffix,
      bytes: asset.bytes.length,
      sha256: createHash('sha256').update(asset.bytes).digest('hex')
    })
    return true
  } catch {
    return false
  } finally {
    if (owned) await unlink(part).catch(() => {})
  }
}

export function embeddedText(source?: SourceLyrics) {
  const text = source?.lyric.replace(/<-?\d+,-?\d+>/g, '').replaceAll('\r\n', '\n').trim()
  return text && !text.includes('\0') && text.length <= tagLength('lyrics') ? text : ''
}

export function lyricFile(source: SourceLyrics, verbatim: boolean): LyricAsset {
  if (verbatim || !/\[\d+:\d+/.test(source.lyric)) return source.native
  return { format: 'lrc', bytes: Buffer.from(source.lyric.replace(/<-?\d+,-?\d+>/g, '')) }
}

// 共用十秒预算，补充内容不可用时不得丢失已有可用歌词或阻塞下载队列。
async function downloadSidecar(candidates: Local[], control: AbortSignal, auxiliary: boolean) {
  const [first, fallback] = candidates
  const deadline = Date.now() + 10000
  const original = await optionalAsset(control, fallback ? 6500 : 10000, (s) => lyrics(first, s))
  if (!fallback || control.aborted) return original
  if (original && (!auxiliary || (original.translation && original.roman))) return original
  const remaining = Math.min(deadline - Date.now(), original ? 3500 : 10000)
  if (remaining <= 0) return original
  const other = await optionalAsset(control, remaining, (s) => lyrics(fallback, s))
  if (!original || !other) return original ?? other
  try {
    return supplementLyrics(original, other)
  } catch {
    return original
  }
}

async function companions(
  job: Job,
  dir: string,
  stem: string,
  source: SourceLyrics,
  prefs: Prefs,
  signal: AbortSignal
) {
  if (prefs.downloadLyricTracks) {
    for (const key of ['trans', 'roma'] as const) {
      let asset = source.tracks[key]
      // 仅按行导出会替代原生容器，此时将内嵌轨道另存，原生伴随文件保持不变。
      if (!asset && !prefs.verbatimTimeline && /\[\d+:\d+/.test(source.lyric)) {
        const text = key === 'trans' ? source.translation : source.roman
        if (text?.trim()) {
          const lines = text.replace(/<-?\d+,-?\d+>/g, '')
          asset = { format: /\[\d+:\d+/.test(lines) ? 'lrc' : 'txt', bytes: Buffer.from(lines) }
        }
      }
      if (asset) await publishSidecar(job, dir, stem, asset, signal, key)
    }
  }
  if (
    prefs.verbatimTimeline &&
    prefs.lyricLrcCopy &&
    source.native.format !== 'lrc' &&
    /\[\d+:\d+/.test(source.lyric)
  ) {
    await publishSidecar(job, dir, stem, lyricFile(source, false), signal)
  }
}

class ChangedRendition extends Error {}

function transferIdentity(recording: Local, quality: Prefs['downloadQuality'] | number, source?: string) {
  return createHash('sha256')
    .update(JSON.stringify([recording.id, recording.source, quality, source]))
    .digest('hex')
}

// 整次传输只对应一份录音。仅凭 200 响应不可确认切源，每次尝试独立计空闲超时。
async function transfer(
  recording: Local,
  job: Job,
  prefs: Prefs,
  temp: string,
  control: AbortSignal,
  owned: () => void,
  refresh: (progressOnly?: boolean) => void,
  bandwidth: Bandwidth,
  live: LivePauses,
  checkpoint?: TransferCheckpoint,
  upgrade?: DownloadUpgrade,
  original?: Job
) {
  control.throwIfAborted()
  const pending = job.checkpointBytes
  const previousSource = job.actualSource
  if (
    recording.video &&
    recording.source === 'BI' &&
    !recording.path &&
    (await saveBiliMovie(
      recording,
      prefs.mvDownloadQuality,
      job,
      temp,
      control,
      owned,
      refresh,
      prefs.mediaTimeout,
      (n, signal) => bandwidth.take(n, signal),
      checkpoint,
      live
    ))
  ) {
    await checkpoint?.clear()
    return '.mp4'
  }
  if (recording.video && (recording.source === 'QI' || recording.source === 'MG')) {
    job.restartReason = 'segments'
    job.actualSource = recording.source
    job.actualQuality = 'MP4'
  }
  if (
    recording.video &&
    (recording.source === 'QI' || recording.source === 'MG') &&
    (await saveQiMovie(
      recording,
      prefs.mvDownloadQuality,
      job,
      temp,
      control,
      owned,
      refresh,
      prefs.mediaTimeout,
      (n, s) => bandwidth.take(n, s),
      checkpoint
    ))
  ) {
    await checkpoint?.clear()
    return '.mp4'
  }
  job.bytes = job.total = 0
  job.actualSource = recording.source
  delete job.actualQuality
  const stalled = new AbortController()
  const idle = setTimeout(() => stalled.abort(), prefs.mediaTimeout * 1000)
  const restartTimer = () => idle.refresh()
  const signal = AbortSignal.any([control, stalled.signal])
  try {
    const quality = recording.video ? prefs.mvDownloadQuality : prefs.downloadQuality
    const identity = (source?: string) => transferIdentity(recording, quality, source)
    const request = (range: string | null) =>
      stream(
        recording,
        range,
        signal,
        quality,
        'download',
        false,
        prefs.javaResolvers,
        range ? checkpoint?.ifRange : undefined,
        job,
        original
      )
    const saved = await checkpoint?.range()
    // 禁止发送其他歌曲或来源的校验标识。
    const range = saved && checkpoint?.matches(identity(previousSource || recording.source)) ? saved : null
    let r = await request(range).catch((error) => {
      if (range && error instanceof Error && /^(incomplete|HTTP 416)$/.test(error.message))
        return request(null)
      throw error
    })
    const rangeReturned = r.status === 206
    let prefixBytes = 0
    if (range && checkpoint && r.status === 206) {
      if (checkpoint.accepts(r, identity(deliveredSource(recording, r)))) {
        prefixBytes = await checkpoint.restore(temp, owned)
        if (process.env.LIGHTMUSIC_TAG_TEST === '1') console.error('LM_CHECK restore.' + prefixBytes)
      } else {
        await r.body?.cancel()
        r = await request(null)
      }
    }
    // 核实实际下载响应。禁止复用解码地址、混拼字节范围或仅凭目录标记切换可播原曲。
    if (!prefixBytes && upgrade) {
      r = await improveDownload(r, upgrade, prefs, signal, restartTimer)
      if (upgrade.used) recording = upgrade.used
    }
    job.actualSource = deliveredSource(recording, r)
    if (job.actualSource && job.actualSource !== job.originalSource)
      job.switched = [...new Set([...(job.switched || []), job.actualSource])]
    job.actualQuality = qualityLabel(recording, r)
    restartTimer()
    const body = await downloadBody(
      r,
      prefixBytes,
      !!recording.video,
      (range) => continueDownload(r, range),
      signal,
      restartTimer
    )
    if (prefixBytes) delete job.restartReason
    else if (range) job.restartReason = rangeReturned ? 'invalid' : 'range'
    else if (pending) job.restartReason = 'invalid'
    else if (job.restartReason === 'segments') delete job.restartReason
    job.resumedBytes = prefixBytes
    delete job.checkpointBytes
    job.bytes = prefixBytes
    job.total = body.total
    try {
      await reserveSpace(dirname(temp), Math.max(0, body.total - prefixBytes), prefs.downloadReserve)
    } catch (error) {
      body.cancel()
      throw error
    }
    job.phase = 'transfer'
    refresh()
    const writer = createWriteStream(temp, { flags: prefixBytes ? 'a' : 'wx' })
    let created = !!prefixBytes
    writer.once('open', () => {
      created = true
      owned()
    })
    const saveCheckpoint = (target: TransferCheckpoint, written?: number) =>
      target.save(temp, r, identity(job.actualSource), job.total, written).catch(() => undefined)
    let snapshot: ReturnType<typeof saveCheckpoint> | undefined
    let last = performance.now()
    let savedBytes = prefixBytes,
      savedAt = last
    const transient = checkpointProblem(r, job.total)
    const detach =
      !prefixBytes &&
      r.status === 200 &&
      (transient === 'weakTag' || transient === 'noTag') &&
      (recording.source === 'BI' || recording.source === 'NC' || recording.source === 'QS')
        ? live.attach(job, writer, signal)
        : undefined
    const timer = setInterval(() => {
      if (live.waiting(job)) {
        restartTimer()
        last = performance.now()
        return
      }
      const now = performance.now()
      job.speed = Math.round(
        ((prefixBytes + writer.bytesWritten - job.bytes) * 1000) / Math.max(1, now - last)
      )
      last = now
      job.bytes = prefixBytes + writer.bytesWritten
      if (
        checkpoint &&
        created &&
        !snapshot &&
        job.bytes < job.total &&
        now - savedAt >= 15000 &&
        job.bytes - savedBytes >= Math.max(1048576, job.total / 10)
      ) {
        savedBytes = job.bytes
        savedAt = now
        snapshot = saveCheckpoint(checkpoint, savedBytes).finally(() => {
          snapshot = undefined
        })
      }
      refresh(true)
    }, 500)
    const { cancel, chunks } = body
    signal.addEventListener('abort', cancel, { once: true })
    writer.once('error', cancel)
    try {
      let interrupted: Error | undefined
      async function* paced() {
        try {
          for await (const chunk of chunks()) {
            await bandwidth.take(chunk.byteLength, signal, restartTimer)
            while (live.waiting(job)) await live.waiting(job)
            signal.throwIfAborted()
            yield chunk
          }
        } catch (error) {
          // 生成器抛错会销毁仍在打开的文件流，丢失 write() 已接收的字节。先写完前缀再报告传输错误，
          // 取消时仍立即中止。
          if (signal.aborted || !(error instanceof Error) || !retryDownload(error)) throw error
          interrupted = error
        }
      }
      await pipeline(paced(), writer, { signal })
      signal.throwIfAborted()
      if (interrupted) throw interrupted
    } finally {
      detach?.()
      signal.removeEventListener('abort', cancel)
      clearInterval(timer)
      delete job.speed
      // 首块被拒时文件可能仍在打开，Windows 下先关闭再移除。
      if (!writer.closed) await new Promise<void>((resolve) => writer.once('close', resolve))
      await snapshot
      job.bytes = prefixBytes + writer.bytesWritten
      if (created && job.bytes && (!job.total || job.bytes < job.total)) {
        if (checkpoint) job.checkpointBytes = await saveCheckpoint(checkpoint)
        if (process.env.LIGHTMUSIC_TAG_TEST === '1' && job.checkpointBytes)
          console.error('LM_CHECK save.' + job.checkpointBytes)
        if (job.checkpointBytes) delete job.restartReason
        else job.restartReason = checkpoint ? checkpointProblem(r, job.total) || 'save' : 'alternate'
      }
    }
    job.bytes = prefixBytes + writer.bytesWritten
    if (!job.bytes || (job.total && job.bytes !== job.total)) throw Error('incomplete')
    if (!job.total) job.total = job.bytes
    await checkpoint?.clear()
    job.phase = 'verify'
    if (prefixBytes && checkpoint && !(await checkpoint.verifyRendition(temp, signal))) {
      job.resumedBytes = 0
      job.restartReason = 'invalid'
      throw new ChangedRendition('incomplete')
    }
    const expected = expectedDuration(r)
    if (expected !== undefined) {
      // 检查完整临时文件，包含续传前缀。短试听也可能有有效文件头及正确的 Content-Length。
      const { parseFile } = await import('music-metadata')
      const { format } = await parseFile(temp, { duration: true, skipCovers: true })
      signal.throwIfAborted()
      if (
        (recording.source === 'QS' || recording.source === 'XM') &&
        (format.hasVideo || format.hasAudio === false)
      )
        throw new NotAvailable('audio-download')
      if (!format.duration || !Number.isFinite(format.duration) || Math.abs(format.duration - expected) > 3)
        throw new NotAvailable('audio-download')
    }
    // 续传从媒体内部开始，即使范围响应标注 octet-stream，也用恢复的文件头识别类型。
    let header: Buffer | undefined
    if (prefixBytes && !recording.video) {
      const file = await open(temp, 'r')
      try {
        const first = Buffer.alloc(128)
        const { bytesRead } = await file.read(first, 0, first.length, 0)
        header = first.subarray(0, bytesRead)
      } finally {
        await file.close()
      }
    }
    const ext = body.extension(header)
    if (!recording.video) {
      const name = ext.slice(1).toUpperCase()
      const seconds = expected ?? recording.duration
      const measured = qualityLabel(recording, r, job.bytes, seconds)
      job.actualQuality = measured.startsWith(name)
        ? measured
        : [name, ...measured.split(' · ').filter((part) => /kbps$/.test(part))].join(' · ')
    }
    return ext
  } catch (error) {
    control.throwIfAborted()
    if (stalled.signal.aborted) throw new DOMException('Download timed out', 'TimeoutError')
    throw error
  } finally {
    clearTimeout(idle)
  }
}

// 来源拒绝后停止向其请求。即便此前返回试听或登录页，其他来源也须独立允许完整下载。
function sourceRefused(error: unknown) {
  return (
    error instanceof NotAvailable ||
    (error instanceof Error &&
      /^(?:(?:HTTP|schema) (?:401|402|403|405|412|429|451)|restricted)$/.test(error.message))
  )
}

function retryDownload(error: unknown) {
  if (error instanceof EmptyMediaLink) return true
  if (!(error instanceof Error) || sourceRefused(error)) return false
  // 切换来源无法修复磁盘、文件名或权限错误。
  const code = (error as NodeJS.ErrnoException).code
  return (
    error.name === 'TimeoutError' ||
    !code ||
    /^(?:ECONNRESET|ECONNREFUSED|ECONNABORTED|ETIMEDOUT|EHOSTUNREACH|EAI_AGAIN|ENOTFOUND|EPIPE|UND_ERR_.*|ERR_STREAM_PREMATURE_CLOSE)$/.test(
      code
    )
  )
}

type PlaybackContext = { duration: number; replacement?: Local; quality?: string }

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
  async enqueue(
    c: QueueRequest,
    directory?: {
      separate: boolean
      skipped: number
      duplicates?: number
      missing?: number
      pending?: number
      partial?: boolean
      alternatives?: Set<string>
      tracks: Map<string, import('../../shared/model').Local>
      publish: (ids: string[]) => void
    }
  ) {
    const lookup = (id: string) => directory?.tracks.get(id) ?? this.lib.data[id]
    const subfolder = directory?.separate && c.name ? folderName(c.name) : undefined
    let ids = [...new Set(c.ids)].filter((id) => lookup(id)?.remote && !(c.lyrics && lookup(id).video))
    if (!ids.length) return ''
    const { prefs: p } = this.lib.s
    const en = p.language === 'en'
    let paused = false
    if (c.preview || p.downloadPreview) {
      const rootFor = (id: string) => (lookup(id).video && this.lib.videoFolder) || this.lib.folder
      const destinations = new Set(ids.map(rootFor))
      const expected = new Map(ids.map((id) => [id, folderPath(rootFor(id), subfolder)]))
      const existing = new Map<string, Set<string>>()
      for (const root of destinations) {
        try {
          await checkFolder(root, subfolder, false)
        } catch {
          return this.tr(
            '无法使用此文件夹，请检查下载目录',
            'Cannot use this folder. Check the download directory.'
          )
        }
        const dir = folderPath(root, subfolder)
        const names = await readdir(dir).catch(() => [])
        existing.set(dir, new Set(names.map((file) => file.toLowerCase())))
      }
      // 目录操作可重复执行，其他文件夹的已有副本不能阻止下载到新位置。大列表须限制并行读写。
      let saved = 0
      if (directory) {
        const files = this.lib.s.jobs.filter((j) => {
          const file = this.lib.published[j.id]
          const dir = expected.get(j.trackId || j.id)
          return (
            dir &&
            file &&
            j.kind !== 'lyrics' &&
            j.state === '已完成' &&
            j.digest &&
            j.integrity === 'ok' &&
            j.total > 0 &&
            pathKey(dirname(file)) === pathKey(dir)
          )
        })
        const found = new Set<string>()
        let index = 0
        await Promise.all(
          Array.from({ length: Math.min(files.length, 8) }, async () => {
            while (index < files.length) {
              const j = files[index++]
              const id = j.trackId || j.id
              const file = this.lib.published[j.id]
              if (found.has(id) || !file || pathKey(dirname(file)) !== pathKey(expected.get(id)!)) continue
              if (
                (await verifiedSize(file, j, true)) &&
                this.lib.published[j.id] === file &&
                j.integrity === 'ok'
              )
                found.add(id)
            }
          })
        )
        ids = ids.filter((id) => !found.has(id))
        saved = found.size
        if (!ids.length)
          return this.tr('这些曲目已保存在目标目录中', 'These tracks are already in this folder')
      }
      const priorIds = new Set(
        this.lib.s.jobs
          .filter((j) => (j.kind === 'lyrics') === !!c.lyrics && j.state === '已完成')
          .map((j) => j.trackId || j.id)
      )
      const seen = new Set<string>()
      const items = ids.map((id) => {
        const t = lookup(id),
          video = t.video && !c.lyrics
        const folder = expected.get(id)!
        const quality = c.lyrics
          ? this.tr('仅歌词', 'Lyrics')
          : video
            ? p.mvDownloadQuality + 'p'
            : qualityName(p.downloadQuality, en)
        const filename = fileStem(p.downloadPattern, {
          artist: t.artist,
          title: t.title,
          id: String(t.remote?.id || id)
        })
        const bytes =
          t.bytes ||
          (!video && !c.lyrics && typeof p.downloadQuality === 'number' && p.downloadQuality < 999000
            ? Math.round((t.duration * p.downloadQuality) / 8)
            : 0)
        const prior = priorIds.has(id)
        const key = join(folder, filename).toLowerCase()
        const conflict =
          seen.has(key) ||
          extensions(c.lyrics ? 'lyrics' : video ? 'video' : 'music').some((ext) =>
            existing.get(folder)?.has(filename.toLowerCase() + '.' + ext)
          )
        seen.add(key)
        const hint =
          t.qualityType != null && !video && !c.lyrics
            ? this.tr('目录最高档位 ', 'Catalogue tier ') +
              ['Hi-Res', 'SQ', 'HQ', 'MQ', 'LQ'][t.qualityType]
            : ''
        return {
          title: filename,
          detail: folder,
          badge: quality,
          reason: [
            t.source,
            directory?.alternatives?.has(id) && this.tr('需尝试换源', 'Needs an alternative'),
            hint,
            conflict && this.tr('可能同名', 'Potential conflict'),
            bytes && !c.lyrics ? '≈ ' + describeBytes(bytes) : this.tr('大小待确认', 'Size unknown'),
            prior ? this.tr('已有下载记录', 'Previously downloaded') : ''
          ]
            .filter(Boolean)
            .join(' · ')
        }
      })
      const policy =
        p.duplicate === 'rename'
          ? this.tr('自动改名', 'rename')
          : p.duplicate === 'skip'
            ? this.tr('跳过', 'skip')
            : this.tr('逐项询问', 'ask')
      const alternativeCount = directory?.alternatives?.size
        ? ids.filter(id => directory.alternatives!.has(id)).length : 0
      const reply = await ask({
        kind: 'audio',
        title: (directory?.partial
          ? this.tr('仅下载可见部分', 'Review partial directory')
          : this.tr('确认下载', 'Review downloads')) + ' · ' + ids.length,
        description:
          (directory?.partial ? this.tr(
            '来源仅返回部分内容，本次只加入下列项目。\n',
            'The source returned part of this directory. Only the listed items will be queued.\n'
          ) : '') +
          (directory ? [...existing.keys()].join(' · ') + '\n' : '') +
          (saved ? this.tr('已保存在目标目录 · ', 'Already in this folder · ') + saved + '\n' : '') +
          (directory?.duplicates
            ? this.tr('已合并重复曲目 · ', 'Duplicate tracks merged · ') + directory.duplicates + '\n'
            : '') +
          (directory?.missing ? this.tr('目录缺失或未提供 · ', 'Missing from directory · ') + directory.missing + '\n' : '') +
          (directory?.skipped ? this.tr('不可下载或本地项目 · ', 'Unavailable or local · ') + directory.skipped + '\n' : '') +
          (directory?.pending ? this.tr('已在下载队列 · ', 'Already queued · ') + directory.pending + '\n' : '') +
          (alternativeCount ? this.tr('需尝试换源，可能无法下载 · ', 'Needs an alternative, availability uncertain · ') + alternativeCount + '\n' : '') +
          this.tr('同名文件将按设置处理，当前为', 'Name conflicts · ') +
          policy +
          this.tr(
            '。实际格式、大小和音质以音源返回为准。',
            ' · Size and quality depend on the delivered file.'
          ),
        items,
        confirm: this.tr('加入队列', 'Queue'),
        alternate: this.tr('先加入并暂停', 'Queue paused')
      })
      if (reply !== 'confirm' && reply !== 'alternate') return ''
      if (directory && ids.some((id) => expected.get(id) !== folderPath(rootFor(id), subfolder)))
        return this.tr('下载路径已更改，请重新确认', 'Download location changed. Review and try again.')
      if (directory) {
        const selected = new Set(ids)
        if ((alternativeCount && !this.lib.s.prefs.downloadSwitch) || this.lib.s.jobs.some(j =>
          j.kind !== 'lyrics' && selected.has(j.trackId || j.id) && (inQueue(j) || j.busy)
        )) return this.tr('下载队列或设置已更改，请重新确认', 'Downloads or settings changed. Review and try again.')
      }
      paused = reply === 'alternate'
    }
    directory?.publish(ids)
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
          const asset = lyricFile(source, this.lib.s.prefs.verbatimTimeline)
          const before = new Set(j.lyricFiles),
            stem = file.slice(0, -extname(file).length)
          if (await publishSidecar(j, dirname(file), stem, asset, signal)) j.lyricFormat = asset.format
          await companions(j, dirname(file), stem, source, this.lib.s.prefs, signal)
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
  private start(job: import('../../shared/model').Job) {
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
    const temp = join(dir, crypto.randomUUID() + '.part')
    let ownTemp = false
    let reserved: string | undefined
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
        await writeNew(temp, bytes, control.signal, () => {
          ownTemp = true
        })
        job.bytes = job.total = bytes.length
      } else {
        const prefs = { ...this.lib.s.prefs }
        if (job.kind === 'music' && job.requested) prefs.downloadQuality = job.requested as AudioLevel
        if (job.kind === 'video' && typeof job.requested === 'number')
          prefs.mvDownloadQuality = job.requested
        if (job.upgradeOf) prefs.downloadSwitch = true
        const write = async (track: Local, upgrade?: DownloadUpgrade) => {
          control.signal.throwIfAborted()
          if (ownTemp) {
            // 上个写入器已关闭。禁止拼接不同录音，独占创建失败时不得删除 .part 文件。
            await unlink(temp)
            ownTemp = false
          }
          job.phase = 'resolve'
          ext = await transfer(
            track,
            job,
            prefs,
            temp,
            control.signal,
            () => {
              ownTemp = true
            },
            (progressOnly) => {
              if (control.signal.aborted || this.running.get(job.id) !== control) return
              if (progressOnly && this.progress) this.progress(job)
              else this.refresh()
            },
            this.bandwidth,
            this.live,
            // 复用已匹配录音的前缀前，再次核对录音标识、来源、所选音质与实际提供方。
            this.lib.resumeDir ? new TransferCheckpoint(this.lib.resumeDir, job.id) : undefined,
            upgrade,
            original && original.actualSource === 'FS' && track === t ? original : undefined
          )
          if (upgrade?.used) track = upgrade.used
          recording = track
        }
        const attempt = async (track: Local, upgrade?: DownloadUpgrade) => {
          let restarted = false
          // 连接中断时重试同一录音，下次尝试由 transfer() 先校验已存前缀。
          for (let n = 0; ; n++) {
            try {
              if (n > 0) job.attempts = (job.attempts || 0) + 1
              await write(track, upgrade)
              return
            } catch (e) {
              const selected = upgrade?.used || track
              if (
                control.signal.aborted &&
                job.bytes > 0 &&
                selected.source !== t.source &&
                selected.source === job.actualSource &&
                selected.remote
              ) {
                // 仅在内存中保留目录条目。用新对象避免复用解析器缓存的交付信息或权限。
                this.pausedMatches.set(job, { ...selected, remote: { ...selected.remote } })
              }
              control.signal.throwIfAborted()
              // 摘要不匹配则整个前缀失效，下次写入重新解析该录音并新建文件。
              if (e instanceof ChangedRendition && !restarted) {
                restarted = true
                continue
              }
              // 更好的响应头也可能伴随传输中断。换源前先将可用候选从头重试。
              if (upgrade?.used && (e instanceof NotAvailable || retryDownload(e))) {
                tried.add(upgrade.used.id)
                upgrade = undefined
                continue
              }
              const code =
                (e as NodeJS.ErrnoException)?.code || ((e as Error)?.cause as NodeJS.ErrnoException)?.code
              const transient =
                /^(ECONNRESET|ECONNABORTED|ETIMEDOUT|EPIPE|EAI_AGAIN|UND_ERR_(SOCKET|HEADERS_TIMEOUT|BODY_TIMEOUT|CONNECT_TIMEOUT|RES_CONTENT_LENGTH_MISMATCH)|ERR_STREAM_PREMATURE_CLOSE)$/.test(
                  code || ''
                ) ||
                (e instanceof Error &&
                  (e.name === 'TimeoutError' || /^HTTP (408|502|504)$/.test(e.message)))
              if (n >= prefs.connectionRetries || !retryDownload(e) || !transient) throw e
              await delay(Math.min(1200, 150 * 2 ** n), undefined, { signal: control.signal })
            }
          }
        }
        const context = this.playback.get(job)
        const original =
          job.upgradeOf &&
          this.lib.s.jobs.find(
            (j) =>
              j.id === job.upgradeOf &&
              (j.trackId || j.id) === t.id &&
              j.state === '已完成' &&
              j.integrity === 'ok'
          )
        const seconds = (original && original.duration) || context?.duration
        const known = !t.duration && seconds && seconds > 0 ? { ...t, duration: seconds } : t
        const reference =
          (job.matchOnly || prefs.downloadSwitch) && canMatchDownload(known)
            ? await downloadReference(known, control.signal, (item) => {
                embedded = item
              })
            : known
        const preferred = context?.replacement
        const programme = sourceManifest(reference.source)?.group === 'program'
        const automatic = prefs.downloadSwitch && canMatchDownload(t, 'automatic')
        const eligible =
          preferred &&
          !preferred.path &&
          preferred.remote &&
          (!programme ||
            sourceManifest(preferred.source)?.group === 'program' ||
            sameRecording(reference, preferred)) &&
          rankSources(reference, [preferred]).length > 0
            ? preferred
            : undefined
        const tried = new Set<string>()
        const tryMatch = async (candidate: Local, peers?: Local[]) => {
          if (tried.has(candidate.id)) return false
          tried.add(candidate.id)
          control.signal.throwIfAborted()
          try {
            const upgrade = sameRecording(reference, candidate)
              ? { reference, candidate, peers, tried, continueSearch: !!job.upgradeOf }
              : undefined
            await attempt(candidate, upgrade)
            return true
          } catch (failure) {
            control.signal.throwIfAborted()
            if (sourceRefused(failure) || retryDownload(failure)) return false
            throw failure
          }
        }
        const match = async (exactOnly = false) => {
          const accepts = (candidate: Local) => !exactOnly || sameRecording(reference, candidate)
          if (eligible && accepts(eligible) && (await tryMatch(eligible))) return true
          for await (const batch of alternativeBatches(reference, control.signal, 'download')) {
            for (const candidate of batch) {
              if (accepts(candidate) && (await tryMatch(candidate, batch))) return true
            }
          }
          control.signal.throwIfAborted()
          return false
        }
        // 暂停的自动升级可能来自其他来源，即使进程重启也须先重新找到获准的录音，再找最佳新候选。
        const resumeMatch = async () => {
          const provider = job.actualSource
          const paused = this.pausedMatches.get(job)
          this.pausedMatches.delete(job)
          if (!provider || provider === t.source || !(job.matchOnly || automatic)) return false
          // 缺少可靠校验标识（如只有弱 ETag）时仍可使用已选录音，从头重新打开。
          if (!job.checkpointBytes || !this.lib.resumeDir) {
            if (
              paused?.source === provider &&
              (job.matchOnly || sameRecording(reference, paused)) &&
              rankSources(reference, [paused]).length > 0
            )
              return tryMatch(paused, [paused])
            return false
          }
          const saved = new TransferCheckpoint(this.lib.resumeDir, job.id)
          if (!(await saved.range()) || saved.matches(transferIdentity(t, prefs.downloadQuality, provider)))
            return false
          const accepts = (candidate: Local) =>
            candidate.source === provider &&
            saved.matches(transferIdentity(candidate, prefs.downloadQuality, provider)) &&
            (job.matchOnly || sameRecording(reference, candidate))
          // 暂停期间搜索顺序可能改变。采用旧字节前重新校验录音、授权和文件版本。
          if (paused && accepts(paused) && rankSources(reference, [paused]).length > 0)
            return tryMatch(paused, [paused])
          if (eligible && accepts(eligible)) return tryMatch(eligible, [eligible])
          for await (const batch of alternativeBatches(reference, control.signal, 'download')) {
            const candidate = batch.find(accepts)
            if (candidate) return tryMatch(candidate, [candidate])
          }
          return false
        }
        const resumedMatch = await resumeMatch()
        if (job.matchOnly) {
          if (!resumedMatch && !(await match())) throw Error('no matching download')
        } else if (!resumedMatch) {
          const upgrade: DownloadUpgrade | undefined =
            prefs.downloadSwitch && canMatchDownload(t)
              ? {
                  reference,
                  playing: eligible && sameRecording(reference, eligible) ? eligible : undefined
                }
              : undefined
          try {
            await attempt(t, upgrade)
          } catch (error) {
            control.signal.throwIfAborted()
            tried.add(t.id)
            if (!automatic) throw error
            const refused = sourceRefused(error)
            if (!refused && !retryDownload(error)) throw error
            // 已知发行版时精确匹配。目录信息不全时仍可经 rankSources 按署名和时长或专辑匹配。
            const exact = (refused || programme) && reference.duration > 0 && !!reference.album
            if (!(await match(exact || !!job.upgradeOf))) throw error
          }
        }
        if (
          !recording.video &&
          (!deliveredLevel(job.actualQuality) || (job.resumedBytes && ext === '.flac'))
        )
          await readFormat(job, temp)
        if (missedPlayback(job.actualQuality, prefs.downloadQuality, context?.quality))
          job.higherPlaybackQuality = context?.quality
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
      const base = fileStem(downloadPattern, {
        artist: t.artist,
        title: t.title,
        id: String(t.remote?.id || t.id)
      })
      // 不同音频扩展名可能共用歌词路径。各下载副本（含升级版）应分别保留伴随文件。
      const stemKey = (path: string) => (process.platform === 'linux' ? path : path.toLowerCase())
      const existing = downloadLyrics && lyricCandidates.length && duplicate === 'rename' ? new Set<string>() : undefined
      if (existing) {
        // 音频移走后歌词可能仍在原处，不能把其他发行版遗留的伴随文件配给新录音。
        const audio = extensions('music')
        const lyrics = extensions('lyrics')
        for (const name of await readdir(dir).catch(() => [] as string[])) {
          const ext = extname(name)
          const suffix = ext.slice(1).toLowerCase()
          const stem = basename(name, ext)
          if (audio.includes(suffix) || lyrics.includes(suffix)) existing.add(stemKey(join(dir, stem)))
          // 直接下载可有意使用用户提供的译文，切源副本则需要独立的伴随文件。
          if (preferOriginal && lyrics.includes(suffix) && /\.(trans|roma)$/i.test(stem))
            existing.add(stemKey(join(dir, basename(stem, extname(stem)))))
        }
      }
      for (let i = 0; i < 10000; i++) {
        const target = join(dir, base + (i ? ' (' + i + ')' : ''))
        if (existing) {
          const key = stemKey(target)
          if (existing.has(key) || this.publishing.has(key)) continue
          reserved = key
          this.publishing.add(key)
        }
        try {
          control.signal.throwIfAborted()
          await publish(temp, target + ext)
        } catch (e) {
          if (reserved) this.publishing.delete(reserved)
          reserved = undefined
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
          const en = this.lib.s.prefs.language === 'en'
          if (
            duplicate === 'skip' ||
            (i === 0 &&
              duplicate === 'ask' &&
              (await ask(
                {
                  kind: 'edit',
                  title: en ? 'A file with this name already exists' : '已存在同名文件',
                  description: en
                    ? 'Keep both files by adding a number to the new filename.'
                    : '自动为新文件添加序号，保留两个文件。',
                  items: [{ title: base + ext, detail: dir }],
                  cancel: en ? 'Skip' : '跳过',
                  confirm: en ? 'Keep both' : '自动改名'
                },
                control.signal
              )) !== 'confirm')
          ) {
            control.signal.throwIfAborted()
            job.state = '已跳过'
            return
          }
          continue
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
          const asset = side && lyricFile(side, this.lib.s.prefs.verbatimTimeline)
          if (asset && (await publishSidecar(job, dir, target, asset, control.signal))) {
            job.lyricFormat = asset.format
            source = side
          } else job.lyricWarning = true
        }
        if (source && !control.signal.aborted)
          await companions(job, dir, target, source, this.lib.s.prefs, control.signal)
        job.state = '已完成'
        this.pendingCompletion = true
        return
      }
      throw Error()
    }
    run()
      .catch((e) => {
        if (process.env.LIGHTMUSIC_TAG_TEST && !control.signal.aborted) {
          const cause =
            e instanceof EmptyMediaLink
              ? 'empty'
              : e instanceof NotAvailable
                ? e.detail
                : /^HTTP \d{3}$/.test(e?.message)
                  ? e.message.slice(5)
                  : e?.message === 'incomplete'
                    ? 'incomplete'
                    : e?.name === 'TimeoutError'
                      ? 'timeout'
                      : e?.message === 'no matching download'
                        ? 'no-match'
                        : e?.message === '来源没有提供可用音频'
                          ? 'bad-type'
                          : /^(?:E[A-Z_]+|UND_ERR_[A-Z_]+)$/.test(e?.cause?.code)
                            ? e.cause.code
                            : 'other'
          console.error('LM_CHECK ' + job.phase + '.' + cause)
        }
        if (!control.signal.aborted) {
          const en = this.lib.s.prefs.language === 'en'
          const say = (zh: string, eng: string) => (en ? eng : zh)
          const problem = mediaIssue(e, en)
          if (e?.message === 'no matching download')
            job.reason = say('未找到可下载的同版录音', 'No matching download available')
          else if (e?.name === 'TimeoutError')
            job.reason = say('下载超时，长时间没有收到数据', 'Download timed out waiting for data')
          else if (problem && !(e instanceof NotAvailable && e.detail === 'unavailable'))
            job.reason = problem
          else if (e?.code === 'ENOSPC' || e?.code === 'EDQUOT')
            job.reason = say('磁盘空间不足', 'Insufficient disk space')
          else if (['EPERM', 'EACCES', 'EROFS'].includes(e?.code))
            job.reason = say('保存目录没有写入权限', 'No write permission for download folder')
          else if (e?.message === 'incomplete')
            job.reason = say('媒体数据不完整，请重试', 'Incomplete transfer, please retry')
          else if (
            e instanceof NotAvailable ||
            /^(?:HTTP (?:401|402|403|451)|restricted)$/.test(e?.message)
          )
            job.reason = say('来源未提供可下载的完整媒体', 'No authorized full media')
          else if (/^HTTP \d{3}$/.test(e?.message))
            job.reason = say('来源返回 ', 'Provider returned ') + e.message
          else if (job.kind === 'lyrics') job.reason = say('未取得歌词', 'Lyrics unavailable')
          else
            job.reason = say(
              '请检查音源可用性、网络和保存目录',
              'Check availability, connection and storage'
            )
        }
        if (job.fileName && this.lib.published[job.id]) {
          job.state = '已完成'
          job.lyricWarning = true
        } else if (control.signal.aborted) job.state = this.stopping.get(job.id) || '中断'
        else {
          job.state = '失败'
          job.issue = ['ENOSPC', 'EDQUOT'].includes(e?.code)
            ? 'space'
            : ['EACCES', 'EPERM', 'EROFS'].includes(e?.code)
              ? 'permission'
              : e instanceof NotAvailable || e?.message === 'no matching download'
                ? 'source'
                : e?.message === 'incomplete'
                  ? 'invalid'
                  : job.kind === 'lyrics'
                    ? 'lyrics'
                    : 'network'
        }
      })
      .finally(async () => {
        if (job.state !== '已暂停') this.pausedMatches.delete(job)
        if (reserved) this.publishing.delete(reserved)
        if (ownTemp) await unlink(temp).catch(() => {})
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
