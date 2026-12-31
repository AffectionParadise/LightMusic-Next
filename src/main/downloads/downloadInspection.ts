import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { parseFile, type IFormat } from 'music-metadata'
import type { Job } from '../../shared/model'
import { audioLevels, deliveredLevel, isHiRes } from '../../shared/quality'

export async function checksum(path: string, signal?: AbortSignal) {
  const hash = createHash('sha256')
  // 校验完整文件时合并小读请求。保留流式背压及每块取消，不把整首录音读入内存。
  for await (const chunk of createReadStream(path, { signal, highWaterMark: 1024 * 1024 })) {
    signal?.throwIfAborted()
    hash.update(chunk)
  }
  signal?.throwIfAborted()
  return hash.digest('hex')
}
// 部分来源仅返回容器，缺时长和音质档位。采用音频解析器测得的码率，不使用请求的下载档位。
export function applyMeasuredRate(j: Job) {
  const label = j.actualQuality || j.format?.toUpperCase()
  const rate = Math.round((j.bitrate || 0) / 1000)
  // 非零偏移的 206 响应不含 STREAMINFO。比较升级与已有副本前，从完整 FLAC 恢复档位。
  if (
    label &&
    /^FLAC\b/i.test(label) &&
    deliveredLevel(label) === 999000 &&
    isHiRes(j.bitDepth || 0, j.sampleRate || 0)
  )
    j.actualQuality = label.replace(/^FLAC/i, 'FLAC · Hi-Res')
  if (
    label &&
    !deliveredLevel(label) &&
    /^(MP3|AAC|M4A|OGG|OPUS|WMA)\b/i.test(label) &&
    j.kind !== 'video' &&
    j.kind !== 'lyrics' &&
    rate > 0 &&
    rate <= 512
  )
    j.actualQuality = label + ' · ' + rate + ' kbps'
}
// 时长校验和发布检查使用同一解析器。按需读取时长，始终跳过封面，不能把测量值跨文件复用。
export async function measureFormat(file: string, duration: boolean) {
  const result = await parseFile(file, { skipCovers: true, duration })
  return result.format
}

async function inspectFormat(j: Job, file: string, confirmed?: IFormat): Promise<IFormat | undefined> {
  if (j.kind === 'lyrics') return
  try {
    return confirmed ?? await measureFormat(file, j.kind !== 'video' && !deliveredLevel(j.actualQuality))
  } catch {
    // 可选格式信息缺失不应阻止其他解码器可播放的文件发布。
  }
}

function applyFormat(j: Job, f: IFormat) {
  j.codec = f.codec || f.container
  j.sampleRate = f.sampleRate
  j.bitDepth = f.bitsPerSample
  j.channels = f.numberOfChannels
  j.bitrate = f.bitrate && Math.round(f.bitrate)
  applyMeasuredRate(j)
  if (f.duration && Number.isFinite(f.duration)) j.duration = f.duration
}

export async function readFormat(j: Job, file: string, confirmed?: IFormat): Promise<boolean> {
  const format = await inspectFormat(j, file, confirmed)
  if (format) applyFormat(j, format)
  return !!format
}

// 标签写入已经结束，摘要和格式检查独立只读。两路都停止后才可发布或清理文件。
export async function verifyDownload(job: Job, file: string, measured: boolean, signal: AbortSignal) {
  signal.throwIfAborted()
  const [digest, format] = await Promise.allSettled([
    checksum(file, signal),
    measured ? undefined : inspectFormat(job, file)
  ])
  signal.throwIfAborted()
  if (digest.status === 'rejected') throw digest.reason
  if (format.status === 'fulfilled' && format.value) applyFormat(job, format.value)
  job.digest = digest.value
  job.verifiedAt = Date.now()
  job.integrity = 'ok'
}

export function betterQuality(before?: string, after?: string) {
  const a = deliveredLevel(before),
    b = deliveredLevel(after)
  return a !== undefined && b !== undefined && audioLevels.indexOf(b) > audioLevels.indexOf(a)
}
