import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { parseBuffer, parseFile, type IFormat } from 'music-metadata'
import type { Job } from '../../shared/model'
import { audioLevels, deliveredLevel, isHiRes } from '../../shared/quality'

const blockSize = 1024 * 1024

async function readDigest(path: string, signal?: AbortSignal, expected?: number, header?: Buffer) {
  let bytes = 0
  const hash = createHash('sha256')
  let single: Buffer | undefined
  let first = true
  // 必须读到文件末尾。只有一块且与发布前的实际长度吻合时才保留它，短读或多块均回到文件解析。
  for await (const chunk of createReadStream(path, { signal, highWaterMark: blockSize })) {
    signal?.throwIfAborted()
    hash.update(chunk)
    if (header && bytes < header.length) chunk.copy(header, bytes)
    bytes += chunk.length
    single = first && chunk.length === expected ? chunk : undefined
    first = false
  }
  signal?.throwIfAborted()
  return { digest: hash.digest('hex'), single, bytes }
}

export async function checksum(path: string, signal?: AbortSignal) {
  return (await readDigest(path, signal)).digest
}

// 校验断点时顺便取得文件头。只接受读到末尾且总长一致的副本，短读不能留下未核验的前缀。
export async function checkpointDigest(path: string, length: number, header?: Buffer) {
  const { digest, bytes } = await readDigest(path, undefined, undefined, header)
  if (bytes !== length) throw Error('incomplete checkpoint')
  return digest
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
export async function measureFormat(file: string, duration: boolean, single?: Buffer) {
  const options = { skipCovers: true, duration }
  // 与文件解析使用同一路径、扩展名和内容探测，不能用下载响应的声明格式替代实测。
  const result = single
    ? await parseBuffer(single, { path: file, size: single.length }, options)
    : await parseFile(file, options)
  return result.format
}

async function inspectFormat(j: Job, file: string, single?: Buffer): Promise<IFormat | undefined> {
  if (j.kind === 'lyrics') return
  try {
    return await measureFormat(file, j.kind !== 'video' && !deliveredLevel(j.actualQuality), single)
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
  if (j.kind === 'lyrics') return false
  const format = confirmed ?? await inspectFormat(j, file)
  if (format) applyFormat(j, format)
  return !!format
}

// 标签写入后才读取摘要。小音频可就地解析，避免逐帧往返磁盘；长文件仍并行只读，两路结束才能清理。
export async function verifyDownload(job: Job, file: string, measured: boolean, signal: AbortSignal) {
  signal.throwIfAborted()
  const small = !measured && job.kind === 'music' && job.bytes > 0 && job.bytes <= blockSize
  const reading = readDigest(file, signal, small ? job.bytes : undefined)
  const inspect = async () => {
    if (measured) return
    const single = small ? (await reading).single : undefined
    signal.throwIfAborted()
    return inspectFormat(job, file, single)
  }
  const [digest, format] = await Promise.allSettled([reading, inspect()])
  signal.throwIfAborted()
  if (digest.status === 'rejected') throw digest.reason
  if (format.status === 'fulfilled' && format.value) applyFormat(job, format.value)
  job.digest = digest.value.digest
  job.verifiedAt = Date.now()
  job.integrity = 'ok'
}

export function betterQuality(before?: string, after?: string) {
  const a = deliveredLevel(before),
    b = deliveredLevel(after)
  return a !== undefined && b !== undefined && audioLevels.indexOf(b) > audioLevels.indexOf(a)
}
