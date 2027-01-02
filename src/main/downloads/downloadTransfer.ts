import type { IFormat } from 'music-metadata'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { dirname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { EmptyMediaLink, NotAvailable } from '../../services/media/mediaPolicy'
import { renditionChecksums } from '../../services/media/mediaResponse'
import {
  continueDownload,
  expectedDuration,
  deliveredSource
} from '../../services/media/responseStream'
import { qualityLabel } from '../../services/media/mediaInspection'
import { stream } from '../../services/media/onlineStream'
import type { Job, Local, Prefs } from '../../shared/model'
import { deliveredLevel } from '../../shared/quality'
import { saveBiliMovie } from './biliMovie'
import { saveQiMovie } from './qiMovie'
import { downloadBody } from './downloadBody'
import type { DownloadFile } from './downloadFiles'
import { LowerDownloadQuality, retryDownload } from './downloadIssue'
import { improveDownload, missedPlayback, type DownloadUpgrade } from './downloadUpgrade'
import type { LivePauses } from './livePauses'
import { type TransferCheckpoint, checkpointProblem } from './transferCheckpoint'
import { measureFormat } from './downloadInspection'
import { reserveSpace, type Bandwidth } from './transferPolicy'

export class ChangedRendition extends Error {}

// 仅保留本任务胜出录音的请求档位和传输标识。续传仍须重新授权并核对原文件标识。
const selectedFiles = new WeakMap<Job, {
  id: string
  target: Prefs['downloadQuality']
  level: Prefs['downloadQuality']
  label: string
  owner: object
}>()

export function forgetSelection(job: Job) {
  selectedFiles.delete(job)
}

export function transferIdentity(
  recording: Local,
  quality: Prefs['downloadQuality'] | number,
  source?: string
) {
  return createHash('sha256')
    .update(JSON.stringify([recording.id, recording.source, quality, source]))
    .digest('hex')
}

export type TransferContext = {
  job: Job
  prefs: Prefs
  file: DownloadFile
  signal: AbortSignal
  refresh: (progressOnly?: boolean) => void
  bandwidth: Bandwidth
  live: LivePauses
  checkpoint?: TransferCheckpoint
}

// 整次传输只对应一份录音。仅凭 200 响应不可确认切源，每次尝试独立计空闲超时。
export async function transfer(
  recording: Local,
  context: TransferContext,
  upgrade?: DownloadUpgrade,
  original?: Job
) {
  const { job, prefs, file, signal: control, refresh, bandwidth, live, checkpoint } = context
  const { path: temp, claim: owned } = file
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
    return { ext: '.mp4', format: undefined }
  }
  const segmented = recording.video && (recording.source === 'QI' || recording.source === 'MG')
  if (segmented) {
    job.restartReason = 'segments'
    job.actualSource = recording.source
    job.actualQuality = 'MP4'
  }
  if (
    segmented &&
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
    return { ext: '.mp4', format: undefined }
  }
  // 取回并核实新响应前保留断点所属来源与音质，断网重试仍需用到这两项。
  if (!pending) {
    job.bytes = job.total = 0
    job.actualSource = recording.source
    delete job.actualQuality
  }
  // 只为请求和等待下一段响应计时。读盘、限速、写入背压和最终核验仍响应用户取消。
  const saved = await checkpoint?.range()
  control.throwIfAborted()
  const stalled = new AbortController()
  let idle: ReturnType<typeof setTimeout> | undefined
  const restartTimer = () => {
    if (idle) idle.refresh()
    else idle = setTimeout(() => stalled.abort(), prefs.mediaTimeout * 1000)
  }
  const pauseTimer = () => {
    clearTimeout(idle)
    idle = undefined
  }
  const signal = AbortSignal.any([control, stalled.signal])
  try {
    const quality = recording.video ? prefs.mvDownloadQuality : prefs.downloadQuality
    const savedFile = selectedFiles.get(job)
    const selected = !recording.video && savedFile?.id === recording.id && savedFile.target === quality
      ? savedFile
      : undefined
    const identity = (source?: string) => transferIdentity(recording, quality, source)
    const request = (range: string | null) =>
      stream(
        recording,
        range,
        signal,
        selected?.level ?? quality,
        'download',
        false,
        prefs.javaResolvers,
        range ? checkpoint?.ifRange : undefined,
        selected?.owner ?? job,
        original,
        range ? checkpoint?.resolver : undefined
      )
    // 禁止发送其他歌曲或来源的校验标识。
    const range = saved && checkpoint?.matches(identity(previousSource || recording.source)) ? saved : null
    restartTimer()
    let r = await request(range).catch((error) => {
      // 重启后可能没有上次实际选中的档位。只有地址确实缺失时才从头重新选档，禁止拼接不同版本。
      if (range && ((!recording.video && error instanceof EmptyMediaLink) ||
          (error instanceof Error && /^(incomplete|HTTP 416)$/.test(error.message))))
        return request(null)
      throw error
    })
    const rangeReturned = r.status === 206
    let prefixBytes = 0
    let header: Buffer | undefined
    if (range && checkpoint && r.status === 206) {
      if (checkpoint.accepts(r, identity(deliveredSource(recording, r)))) {
        pauseTimer()
        if (!recording.video) header = Buffer.alloc(128)
        prefixBytes = await checkpoint.restore(temp, owned, header)
        signal.throwIfAborted()
        restartTimer()
        if (process.env.LIGHTMUSIC_TAG_TEST === '1') console.error('LM_CHECK restore.' + prefixBytes)
      } else {
        await r.body?.cancel()
        r = await request(null)
      }
    }
    // 核实实际下载响应。禁止复用解码地址、混拼字节范围或仅凭目录标记切换可播原曲。
    const previous = selected?.label ?? (pending && saved && !recording.video ? job.actualQuality : undefined)
    const prior = deliveredLevel(previous)
    const target = prefs.downloadQuality
    const recovery = !prefixBytes && prior && missedPlayback(qualityLabel(recording, r), target, previous)
      ? { track: recording, level: typeof target === 'number' && (typeof prior === 'string' || prior > target)
        ? target : prior }
      : undefined
    const plan: DownloadUpgrade | undefined = upgrade ??
      (recovery ? { reference: recording, peers: [] } : undefined)
    if (!prefixBytes && plan) {
      // 比较使用独立的时间上限，超时应保留已收到的文件，不能让传输空闲计时同时中断它。
      pauseTimer()
      r = await improveDownload(r, plan, prefs, signal, refresh, recovery)
      if (plan.used) recording = plan.used
      if (pending && saved && recovery && missedPlayback(qualityLabel(recording, r), target, previous)) {
        void r.body?.cancel().catch(() => {})
        throw new LowerDownloadQuality()
      }
    }
    job.actualSource = deliveredSource(recording, r)
    if (job.actualSource && job.actualSource !== job.originalSource)
      job.switched = [...new Set([...(job.switched || []), job.actualSource])]
    job.actualQuality = prefixBytes && prior ? previous : qualityLabel(recording, r)
    if (!recording.video && job.actualQuality) {
      const choice = prefixBytes ? undefined : plan
      selectedFiles.set(job, {
        id: recording.id, target, label: job.actualQuality,
        level: choice?.usedLevel ?? selected?.level ?? target,
        owner: choice?.usedTransfer ?? selected?.owner ?? job
      })
    }
    restartTimer()
    const body = await downloadBody(
      r,
      prefixBytes,
      !!recording.video,
      (range) => continueDownload(r, range),
      signal,
      restartTimer,
      header?.subarray(0, prefixBytes)
    )
    if (prefixBytes) delete job.restartReason
    else if (range) job.restartReason = rangeReturned ? 'invalid' : 'range'
    else if (pending) job.restartReason = 'invalid'
    else if (job.restartReason === 'segments') delete job.restartReason
    job.resumedBytes = prefixBytes
    delete job.checkpointBytes
    job.bytes = prefixBytes
    job.total = body.total
    pauseTimer()
    try {
      await reserveSpace(dirname(temp), Math.max(0, body.total - prefixBytes), prefs.downloadReserve)
      body.checkInitial()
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
    let sampled = prefixBytes
    let savedBytes = prefixBytes,
      savedAt = last
    const { transient } = body
    const detach =
      !prefixBytes &&
      r.status === 200 &&
      (transient === 'weakTag' || transient === 'noTag') &&
      (recording.source === 'BI' || recording.source === 'NC' || recording.source === 'QS')
        ? live.attach(job, writer, signal)
        : undefined
    const timer = setInterval(() => {
      if (live.waiting(job)) {
        idle?.refresh()
        last = performance.now()
        return
      }
      const now = performance.now()
      const written = prefixBytes + writer.bytesWritten
      job.speed = Math.round(((written - sampled) * 1000) / Math.max(1, now - last))
      last = now
      sampled = written
      job.bytes = written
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
        let first = true
        try {
          restartTimer()
          for await (const chunk of chunks()) {
            pauseTimer()
            await bandwidth.take(chunk.byteLength, signal)
            while (live.waiting(job)) await live.waiting(job)
            signal.throwIfAborted()
            yield chunk
            if (first && chunk.byteLength) {
              first = false
              // 首段可能是断流或暂停前唯一的数据。和在线暂停一样，排在本次写入之后确认，
              // 不等半秒定时器，也不把网络已接收但尚未写入文件的字节计入进度。
              if (!writer.destroyed && !signal.aborted && prefixBytes + chunk.byteLength < job.total)
                writer.write(Buffer.alloc(0), error => {
                  if (error || writer.destroyed || signal.aborted || live.waiting(job)) return
                  const written = prefixBytes + writer.bytesWritten
                  if (written <= job.bytes || written >= job.total) return
                  job.bytes = written
                  refresh(true)
                })
            }
            restartTimer()
          }
        } catch (error) {
          // 生成器抛错会销毁仍在打开的文件流，丢失 write() 已接收的字节。先写完前缀再报告传输错误，
          // 取消时仍立即中止。
          if (signal.aborted || !(error instanceof Error) || !retryDownload(error)) throw error
          interrupted = error
        } finally {
          pauseTimer()
        }
      }
      await pipeline(paced(), writer, { signal })
      signal.throwIfAborted()
      if (interrupted) throw interrupted
    } finally {
      pauseTimer()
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
    // 维基共享资源用 SHA-1 标识公开原件。核对含断点前缀的完整字节，写入标签后文件将发生改变。
    if (recording.source === 'WM') {
      const expected = renditionChecksums.get(r)
      if (!expected || !/^[a-f0-9]{40}$/.test(expected)) throw Error('incomplete')
      const digest = createHash('sha1')
      for await (const bytes of createReadStream(temp, { signal })) digest.update(bytes)
      if (digest.digest('hex') !== expected) throw new ChangedRendition('incomplete')
    }
    if (recording.source !== 'WM' && prefixBytes && checkpoint && !(await checkpoint.verifyRendition(temp, signal))) {
      job.resumedBytes = 0
      job.restartReason = 'invalid'
      throw new ChangedRendition('incomplete')
    }
    let verifiedFormat: IFormat | undefined
    const expected = expectedDuration(r)
    if (expected !== undefined) {
      // 检查完整临时文件，包含续传前缀。短试听也可能有有效文件头及正确的 Content-Length。
      const format = await measureFormat(temp, true)
      verifiedFormat = format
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
    const ext = body.extension()
    if (!recording.video) {
      const name = ext.slice(1).toUpperCase()
      const seconds = expected ?? recording.duration
      const measured = qualityLabel(recording, r, job.bytes, seconds)
      job.actualQuality = measured.startsWith(name)
        ? measured
        : [name, ...measured.split(' · ').filter((part) => /kbps$/.test(part))].join(' · ')
    }
    signal.throwIfAborted()
    return { ext, format: verifiedFormat }
  } catch (error) {
    control.throwIfAborted()
    if (stalled.signal.aborted) throw new DOMException('Download timed out', 'TimeoutError')
    throw error
  } finally {
    clearTimeout(idle)
  }
}
