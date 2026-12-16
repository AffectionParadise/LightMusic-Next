import { dialog, shell } from 'electron'
import type { Job, Local, Prefs } from '../shared/model'
import { acceptsJob, downloadName, extensions, type JobAction } from '../shared/download'
import { fileStem } from '../core/naming'
import type { SourceLyrics, LyricAsset } from '../services/sourceLyrics'
import { isLyricFormat } from '../shared/lyricFiles'
import { constants, createWriteStream } from 'node:fs'
import { mkdir, link, unlink, open, lstat, copyFile, realpath } from 'node:fs/promises'
import { join, basename, extname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { EmptyMediaLink, NotAvailable } from '../services/mediaSources'
import {
  deliveredSource,
  qualityLabel,
  stream,
  lyrics,
  alternativeBatches,
  mediaIssue
} from '../services/online'
import type { Library } from './library'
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
async function matchesFile(path: string, job: Job) {
  const ext = extname(path).slice(1).toLowerCase()
  const size = job.total || job.bytes
  if (
    !downloadName(basename(path)) ||
    (job.kind === 'lyrics' ? !isLyricFormat(ext) : !extensions(job.kind).includes(ext)) ||
    (job.format && ext !== job.format)
  )
    return false
  return lstat(path)
    .then((s) => s.isFile() && s.size > 0 && (!size || s.size === size))
    .catch(() => false)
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
async function publishSidecar(dir: string, stem: string, asset: LyricAsset, signal: AbortSignal) {
  const part = join(dir, crypto.randomUUID() + '.part')
  let owned = false
  try {
    signal.throwIfAborted()
    await writeNew(part, asset.bytes, signal, () => {
      owned = true
    })
    signal.throwIfAborted()
    await publish(part, stem + '.' + asset.format)
    return true
  } catch {
    return false
  } finally {
    if (owned) await unlink(part).catch(() => {})
  }
}

async function companions(
  dir: string,
  stem: string,
  source: SourceLyrics,
  prefs: Prefs,
  signal: AbortSignal
) {
  if (prefs.downloadLyricTracks) {
    for (const key of ['trans', 'roma'] as const) {
      const asset = source.tracks[key]
      if (asset) await publishSidecar(dir, stem + '.' + key, asset, signal)
    }
  }
  if (prefs.lyricLrcCopy && source.native.format !== 'lrc' && /\[\d+:\d+/.test(source.lyric)) {
    const bytes = Buffer.from(source.lyric.replace(/<-?\d+,-?\d+>/g, ''))
    await publishSidecar(dir, stem, { format: 'lrc', bytes }, signal)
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
  refresh: () => void
) {
  control.throwIfAborted()
  job.bytes = job.total = 0
  job.actualSource = recording.source
  delete job.actualQuality
  const stalled = new AbortController()
  const idle = setTimeout(() => stalled.abort(), prefs.mediaTimeout * 1000)
  const restartTimer = () => idle.refresh()
  const signal = AbortSignal.any([control, stalled.signal])
  try {
    const r = await stream(
      recording,
      null,
      signal,
      recording.video ? prefs.mvDownloadQuality : prefs.downloadQuality,
      'download',
      false,
      prefs.javaResolvers
    )
    job.actualSource = deliveredSource(recording, r)
    job.actualQuality = qualityLabel(recording, r)
    const mime = r.headers.get('content-type') || ''
    const ext = recording.video
      ? '.mp4'
      : /flac/i.test(mime)
        ? '.flac'
        : /mp4/i.test(mime)
          ? '.m4a'
          : /aac/i.test(mime)
            ? '.aac'
            : '.mp3'
    if (!r.body || r.status !== 200 || r.headers.has('content-range')) {
      await r.body?.cancel()
      throw Error(r.status === 206 || r.headers.has('content-range') ? 'incomplete' : 'HTTP ' + r.status)
    }
    restartTimer()
    job.total = Number(r.headers.get('content-length')) || 0
    const writer = createWriteStream(temp, { flags: 'wx' })
    writer.once('open', owned)
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      job.speed = Math.round(((writer.bytesWritten - job.bytes) * 1000) / Math.max(1, now - last))
      last = now
      job.bytes = writer.bytesWritten
      refresh()
    }, 500)
    const reader = r.body.getReader()
    const cancel = () => {
      void reader.cancel().catch(() => {})
    }
    signal.addEventListener('abort', cancel, { once: true })
    writer.once('error', cancel)
    async function* chunks() {
      // Some CDNs send login pages with a 200 response and an audio content type.
      let prefix = Buffer.alloc(0)
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) return
          if (!value.length) continue
          restartTimer()
          if (prefix.length < 128) {
            prefix = Buffer.concat([prefix, value.subarray(0, 128 - prefix.length)])
            if (/^[\s\uFEFF]*(?:[<{\[]|#EXTM3U)/i.test(prefix.toString('utf8'))) throw new NotAvailable()
          }
          yield value
        }
      } finally {
        await reader.cancel().catch(() => {})
      }
    }
    try {
      await pipeline(chunks(), writer, { signal })
      signal.throwIfAborted()
    } finally {
      signal.removeEventListener('abort', cancel)
      clearInterval(timer)
      delete job.speed
      // A rejected first chunk can race the file open. Close before unlinking on Windows.
      if (!writer.closed) await new Promise<void>((resolve) => writer.once('close', resolve))
    }
    job.bytes = writer.bytesWritten
    if (!job.bytes || (job.total && job.bytes !== job.total)) throw Error('incomplete')
    if (!job.total) job.total = job.bytes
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

export class Downloads {
  running = new Map<string, AbortController>()
  constructor(
    private lib: Library,
    private refresh: () => void
  ) {}
  batch(action: JobAction, selected = this.lib.s.jobs.slice()) {
    const wanted = new Set(selected)
    const jobs = this.lib.s.jobs.filter((j) => wanted.has(j) && acceptsJob(j, action))
    if (action === 'remove') {
      const remove = new Set(jobs)
      this.lib.s.jobs = this.lib.s.jobs.filter((j) => !remove.has(j))
      for (const j of jobs) delete this.lib.published[j.id]
    } else
      for (const j of jobs) {
        if (action === 'cancel') this.stop(j.id)
        else this.retry(j.id)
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
      this.add(job.trackId || job.id, job.kind)
  }
  async completed(jobId: string) {
    const j = this.lib.s.jobs.find((j) => j.id === jobId)
    const path = this.lib.published[jobId]
    if (
      j?.state !== '已完成' ||
      typeof path !== 'string' ||
      !j.fileName ||
      basename(path) !== j.fileName ||
      !(await matchesFile(path, j))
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
      if (folder && (!name || (before && (await matchesFile(before, job))))) continue
      const path = folder ? join(root, name!) : chosen
      if (!(await matchesFile(path, job))) continue
      if (job.state !== '已完成' || !this.lib.s.jobs.includes(job) || before !== this.lib.published[job.id])
        continue
      this.lib.published[job.id] = path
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
  add(trackId: string, kind: 'lyrics' | 'music' | 'video' = 'music') {
    const t = this.lib.data[trackId]
    if (t?.video && kind === 'lyrics') return
    if (kind !== 'lyrics') kind = t?.video ? 'video' : 'music'
    const id = kind === 'lyrics' ? 'lyric-' + trackId : trackId
    if (
      !t?.remote ||
      this.running.has(id) ||
      this.lib.s.jobs.some((j) => j.id === id && j.state === '等待中')
    )
      return
    delete this.lib.published[id]
    const s = this.lib.s
    s.jobs = [
      { id, trackId, kind, actualSource: t.source, title: t.title, bytes: 0, total: 0, state: '等待中' },
      ...s.jobs.filter((j) => j.id !== id)
    ]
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
  private start(job: import('../shared/model').Job) {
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
        const { bytes, format } = source.native
        ext = '.' + format
        await writeNew(temp, bytes, control.signal, () => {
          ownTemp = true
        })
        job.bytes = job.total = bytes.length
      } else {
        const prefs = this.lib.s.prefs
        const attempt = async (track: Local) => {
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
            this.refresh
          )
          recording = track
        }
        try {
          await attempt(t)
        } catch (error) {
          control.signal.throwIfAborted()
          if (!prefs.downloadSwitch || t.video || t.source === 'ME' || !retryDownload(error)) throw error
          let recovered = false
          for await (const batch of alternativeBatches(t, control.signal, 'download')) {
            for (const candidate of batch) {
              control.signal.throwIfAborted()
              try {
                await attempt(candidate)
                recovered = true
                break
              } catch (failure) {
                control.signal.throwIfAborted()
                // A refusal from a candidate excludes that recording. A local
                // write failure stops the job, regardless of the candidate.
                if (
                  !(failure instanceof NotAvailable) &&
                  !retryDownload(failure) &&
                  !(
                    failure instanceof Error &&
                    /^(?:HTTP (401|402|403|451)|restricted)$/.test(failure.message)
                  )
                )
                  throw failure
              }
            }
            if (recovered) break
          }
          if (!recovered) throw error
        }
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
          if (
            duplicate === 'skip' ||
            (i === 0 &&
              duplicate === 'ask' &&
              (
                await dialog.showMessageBox({
                  message: '同名文件已存在，是否自动改名？',
                  detail: base + ext,
                  buttons: ['跳过', '改名'],
                  cancelId: 0
                })
              ).response === 0)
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
          const side = await lyrics(recording, control.signal).catch(() => undefined)
          if (side && (await publishSidecar(dir, target, side.native, control.signal))) {
            job.lyricFormat = side.native.format
            source = side
          }
        }
        if (source && !control.signal.aborted)
          await companions(dir, target, source, this.lib.s.prefs, control.signal)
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
          if (e?.name === 'TimeoutError')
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
