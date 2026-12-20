import { createHash } from 'node:crypto'
import { saveQiMovie } from './qiMovie'
import { TransferCheckpoint } from './transferCheckpoint'
import { downloadBody, optionalAsset } from './downloadBody'
import { tagDownload } from './downloadTags'
import { dialog, shell, type WebContents } from 'electron'
import type { Job, Local, Prefs } from '../../shared/model'
import { improveDownload, missedPlayback, type DownloadUpgrade } from './downloadUpgrade'
import { rankSources, sameRecording } from '../../core/match'
import {
  acceptsJob,
  canMatchDownload,
  downloadName,
  extensions,
  type JobAction
} from '../../shared/download'
import { fileStem } from '../../core/naming'
import type { SourceLyrics, LyricAsset } from '../../services/lyrics/sourceLyrics'
import { verifiedSize, removeDownloads } from './removal'
import { ask } from '../decision'
import { constants, createWriteStream } from 'node:fs'
import { mkdir, link, unlink, open, copyFile, realpath } from 'node:fs/promises'
import { join, basename, extname } from 'node:path'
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
    // Removable media and restricted file systems can deny hard links.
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

// Use the final audio/lyric stem, including automatic renames. Failure or
// cancellation of a companion file must never replace an existing file.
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
    // A pre-existing file that failed exclusive publication is never ours.
    job.lyricFiles ??= []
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

export function lyricFile(source: SourceLyrics, verbatim: boolean): LyricAsset {
  if (verbatim || !/\[\d+:\d+/.test(source.lyric)) return source.native
  return { format: 'lrc', bytes: Buffer.from(source.lyric.replace(/<-?\d+,-?\d+>/g, '')) }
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
      const asset = source.tracks[key]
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

// The entire transfer belongs to a single recording. A 200 response by itself
// cannot commit a source switch. Each attempt has an independent idle deadline.
async function transfer(
  recording: Local,
  job: Job,
  prefs: Prefs,
  temp: string,
  control: AbortSignal,
  owned: () => void,
  refresh: () => void,
  checkpoint?: TransferCheckpoint,
  upgrade?: DownloadUpgrade
) {
  control.throwIfAborted()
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
      prefs.mediaTimeout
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
    const identity = (source?: string) =>
      createHash('sha256')
        .update(JSON.stringify([recording.id, recording.source, quality, source]))
        .digest('hex')
    const request = (range: string | null) =>
      stream(recording, range, signal, quality, 'download', false, prefs.javaResolvers)
    const range = (await checkpoint?.range()) ?? null
    let r = await request(range).catch((error) => {
      if (range && error instanceof Error && /^(incomplete|HTTP 416)$/.test(error.message))
        return request(null)
      throw error
    })
    let prefixBytes = 0
    if (range && checkpoint && r.status === 206) {
      if (checkpoint.accepts(r, identity(deliveredSource(recording, r)))) {
        prefixBytes = await checkpoint.restore(temp, owned)
      } else {
        await r.body?.cancel()
        r = await request(null)
      }
    }
    // Check the download response itself. Never reuse a decoder URL, mix byte
    // ranges, or switch a playable original on the strength of a catalogue flag.
    if (!prefixBytes && upgrade) {
      r = await improveDownload(r, upgrade, prefs, signal, restartTimer)
      if (upgrade.used) {
        recording = upgrade.used
        checkpoint = undefined
      }
    }
    job.actualSource = deliveredSource(recording, r)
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
    job.bytes = prefixBytes
    job.total = body.total
    const writer = createWriteStream(temp, { flags: prefixBytes ? 'a' : 'wx' })
    let created = !!prefixBytes
    writer.once('open', () => {
      created = true
      owned()
    })
    let snapshot: Promise<void> | undefined
    let last = performance.now()
    let savedBytes = prefixBytes,
      savedAt = last
    const timer = setInterval(() => {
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
        snapshot = checkpoint
          .save(temp, r, identity(job.actualSource), job.total, savedBytes)
          .catch(() => {})
          .finally(() => {
            snapshot = undefined
          })
      }
      refresh()
    }, 500)
    const { cancel, chunks } = body
    signal.addEventListener('abort', cancel, { once: true })
    writer.once('error', cancel)
    try {
      await pipeline(chunks(), writer, { signal })
      signal.throwIfAborted()
    } finally {
      signal.removeEventListener('abort', cancel)
      clearInterval(timer)
      delete job.speed
      // A rejected first chunk can race the file open. Close before unlinking on Windows.
      if (!writer.closed) await new Promise<void>((resolve) => writer.once('close', resolve))
      await snapshot
      if (checkpoint && created && prefixBytes + writer.bytesWritten < job.total)
        await checkpoint.save(temp, r, identity(job.actualSource), job.total).catch(() => {})
    }
    job.bytes = prefixBytes + writer.bytesWritten
    if (!job.bytes || (job.total && job.bytes !== job.total)) throw Error('incomplete')
    if (!job.total) job.total = job.bytes
    await checkpoint?.clear()
    const expected = expectedDuration(r)
    if (expected !== undefined) {
      // Check the completed temporary file, including any resumed prefix.
      // A short preview can have a valid signature and a correct Content-Length.
      const { parseFile } = await import('music-metadata')
      const { format } = await parseFile(temp, { duration: true, skipCovers: true })
      signal.throwIfAborted()
      if (!format.duration || !Number.isFinite(format.duration) || Math.abs(format.duration - expected) > 3)
        throw new NotAvailable('audio-download')
    }
    // A resumed response starts inside the media. Use the restored header
    // for type detection even if the range reply reports octet-stream.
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

function retryDownload(error: unknown) {
  if (error instanceof EmptyMediaLink) return true
  if (error instanceof NotAvailable || !(error instanceof Error)) return false
  if (/^(?:(?:HTTP|schema) (?:401|402|403|405|412|429|451)|restricted)$/.test(error.message)) return false
  // Changing providers cannot recover a disk, filename or permission error.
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
  private playback = new WeakMap<Job, PlaybackContext>()
  running = new Map<string, AbortController>()
  constructor(
    private lib: Library,
    private refresh: () => void,
    private current?: (track: Local) => PlaybackContext | undefined,
    private coverWindow?: () => WebContents | undefined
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
      return await removeDownloads(this.lib, selected, (done) => this.batch('remove', done))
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
      this.add(job.trackId || job.id, job.kind, job.matchOnly, this.playback.get(job))
  }
  async completed(jobId: string) {
    const j = this.lib.s.jobs.find((j) => j.id === jobId)
    const path = this.lib.published[jobId]
    if (
      j?.state !== '已完成' ||
      typeof path !== 'string' ||
      !j.fileName ||
      basename(path) !== j.fileName ||
      !(await verifiedSize(path, j))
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
      if (folder && (!name || (before && (await verifiedSize(before, job))))) continue
      const path = folder ? join(root, name!) : chosen
      const size = await verifiedSize(path, job)
      if (!size) continue
      if (job.state !== '已完成' || !this.lib.s.jobs.includes(job) || before !== this.lib.published[job.id])
        continue
      this.lib.published[job.id] = path
      if (!job.bytes && !job.total) job.bytes = job.total = size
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
    retryContext?: PlaybackContext
  ) {
    const t = this.lib.data[trackId]
    if (t?.video && kind === 'lyrics') return
    if (kind !== 'lyrics') kind = t?.video ? 'video' : 'music'
    const id = kind === 'lyrics' ? 'lyric-' + trackId : trackId
    if (
      !t?.remote ||
      (matchOnly && (kind !== 'music' || !canMatchDownload(t))) ||
      this.running.has(id) ||
      this.lib.s.jobs.some((j) => j.id === id && j.state === '等待中')
    )
      return
    delete this.lib.published[id]
    const s = this.lib.s
    const job: Job = {
      id,
      trackId,
      kind,
      actualSource: t.source,
      title: t.title,
      bytes: 0,
      total: 0,
      state: '等待中'
    }
    if (matchOnly) job.matchOnly = true
    const current = kind === 'music' && (this.current?.(t) ?? retryContext)
    if (current) this.playback.set(job, current)
    s.jobs = [job, ...s.jobs.filter((j) => j.id !== id)]
    this.pump()
  }
  stop(id: string) {
    const j = this.lib.s.jobs.find((j) => j.id === id)
    if (j?.state === '等待中') j.state = '中断'
    this.running.get(id)?.abort()
  }
  pump() {
    while (this.running.size < this.lib.s.prefs.concurrency) {
      const job = this.lib.s.jobs.findLast((j) => j.state === '等待中')
      if (!job) return
      this.start(job)
    }
  }
  private start(job: import('../../shared/model').Job) {
    const control = new AbortController()
    this.running.set(job.id, control)
    job.state = '下载中'
    const t = this.lib.data[job.trackId || job.id],
      dir = (job.kind === 'video' && this.lib.videoFolder) || this.lib.folder
    const temp = join(dir, crypto.randomUUID() + '.part')
    let ownTemp = false
    const run = async () => {
      await mkdir(dir, { recursive: true })
      control.signal.throwIfAborted()
      let ext = '.mp3',
        recording = t
      let source: SourceLyrics | undefined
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
        const prefs = this.lib.s.prefs
        const write = async (track: Local, upgrade?: DownloadUpgrade) => {
          control.signal.throwIfAborted()
          if (ownTemp) {
            // The previous writer has closed. Never append different recordings,
            // or delete a .part file when exclusive creation failed.
            await unlink(temp)
            ownTemp = false
          }
          ext = await transfer(
            track,
            job,
            prefs,
            temp,
            control.signal,
            () => {
              ownTemp = true
            },
            this.refresh,
            track === t && this.lib.resumeDir
              ? new TransferCheckpoint(this.lib.resumeDir, job.id)
              : undefined,
            upgrade
          )
          if (upgrade?.used) track = upgrade.used
          if (track !== t && this.lib.resumeDir)
            await new TransferCheckpoint(this.lib.resumeDir, job.id).clear()
          recording = track
        }
        const attempt = async (track: Local, upgrade?: DownloadUpgrade) => {
          // Retry an interrupted connection on the same recording. transfer()
          // validates the saved prefix before it can be used on the next attempt.
          for (let n = 0; ; n++) {
            try {
              await write(track, upgrade)
              return
            } catch (e) {
              control.signal.throwIfAborted()
              // A better header can still precede an interrupted transfer. Retry
              // the working candidate from byte zero before looking elsewhere.
              if (upgrade?.used && (e instanceof NotAvailable || retryDownload(e))) {
                tried.add(upgrade.used.id)
                upgrade = undefined
                continue
              }
              const code =
                (e as NodeJS.ErrnoException)?.code || ((e as Error)?.cause as NodeJS.ErrnoException)?.code
              if (
                n >= prefs.connectionRetries ||
                !retryDownload(e) ||
                !/^(ECONNRESET|ECONNABORTED|ETIMEDOUT|EPIPE|UND_ERR_(SOCKET|BODY_TIMEOUT|CONNECT_TIMEOUT|RES_CONTENT_LENGTH_MISMATCH)|ERR_STREAM_PREMATURE_CLOSE)$/.test(
                  code || ''
                )
              )
                throw e
            }
          }
        }
        const context = this.playback.get(job)
        const reference =
          !t.duration && context && context.duration > 0 ? { ...t, duration: context.duration } : t
        const preferred = context?.replacement
        const eligible =
          preferred && !preferred.path && preferred.remote && rankSources(reference, [preferred]).length > 0
            ? preferred
            : undefined
        const tried = new Set<string>()
        const tryMatch = async (candidate: Local, peers?: Local[]) => {
          if (tried.has(candidate.id)) return false
          tried.add(candidate.id)
          control.signal.throwIfAborted()
          try {
            const upgrade = sameRecording(reference, candidate)
              ? { reference, candidate, peers, tried }
              : undefined
            await attempt(candidate, upgrade)
            return true
          } catch (failure) {
            control.signal.throwIfAborted()
            if (
              failure instanceof NotAvailable ||
              retryDownload(failure) ||
              (failure instanceof Error &&
                /^(?:(?:HTTP|schema) (401|402|403|405|412|429|451)|restricted)$/.test(failure.message))
            )
              return false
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
        if (job.matchOnly) {
          if (!(await match())) throw Error('no matching download')
        } else {
          const upgrade: DownloadUpgrade | undefined =
            prefs.downloadSwitch && canMatchDownload(t)
              ? { reference, playing: eligible && sameRecording(reference, eligible) ? eligible : undefined }
              : undefined
          try {
            await attempt(t, upgrade)
          } catch (error) {
            control.signal.throwIfAborted()
            tried.add(t.id)
            if (!prefs.downloadSwitch || !canMatchDownload(t)) throw error
            // No downloadable rendition here. Only an independently authorized exact
            // match may replace it. Never retry previews, login pages or partial files.
            const unavailable =
              error instanceof NotAvailable &&
              error.detail === 'audio-download' &&
              !ownTemp &&
              !job.bytes &&
              reference.duration > 0 &&
              !!reference.album
            if (!unavailable && !retryDownload(error)) throw error
            if (!(await match(unavailable))) throw error
          }
        }
        if (missedPlayback(job.actualQuality, prefs.downloadQuality, context?.quality))
          job.higherPlaybackQuality = context?.quality
      }
      if (!recording.video && job.kind !== 'video' && job.kind !== 'lyrics') {
        const size = await tagDownload(temp, ext, t, control.signal, recording, this.coverWindow?.())
        // Playback, relinking and removal verify against the published file size.
        if (size !== undefined) job.bytes = job.total = size
        else job.tagWarning = true
      }
      const { downloadPattern, duplicate } = this.lib.s.prefs
      const base = fileStem(downloadPattern, {
        artist: t.artist,
        title: t.title,
        id: String(t.remote?.id || t.id)
      })
      for (let i = 0; i < 10000; i++) {
        const target = join(dir, base + (i ? ' (' + i + ')' : ''))
        try {
          control.signal.throwIfAborted()
          await publish(temp, target + ext)
        } catch (e) {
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
        if (!t.video && job.kind !== 'lyrics' && this.lib.s.prefs.downloadLyrics) {
          // The media file has already been committed. An optional provider
          // ignoring cancellation must not hold the queue at 100% forever.
          const side = await optionalAsset(control.signal, 10000, (signal) => lyrics(recording, signal))
          const asset = side && lyricFile(side, this.lib.s.prefs.verbatimTimeline)
          if (asset && (await publishSidecar(job, dir, target, asset, control.signal))) {
            job.lyricFormat = asset.format
            source = side
          }
        }
        if (source && !control.signal.aborted)
          await companions(job, dir, target, source, this.lib.s.prefs, control.signal)
        job.state = '已完成'
        return
      }
      throw Error()
    }
    run()
      .catch((e) => {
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
        job.state = control.signal.aborted ? '中断' : '失败'
      })
      .finally(async () => {
        if (ownTemp) await unlink(temp).catch(() => {})
        this.running.delete(job.id)
        this.pump()
        this.refresh()
      })
  }
}
