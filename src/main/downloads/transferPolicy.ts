import { setTimeout as delay } from 'node:timers/promises'
import { statfs } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import type { IFormat } from 'music-metadata'
import type { Job } from '../../shared/model'
import { audioLevels, deliveredLevel, isHiRes } from '../../shared/quality'

// 每个播放器共用一个预算。等待中检查设置与取消状态，主动等待和网络停滞分开计时。
export class Bandwidth {
  private tokens = 0
  private last = performance.now()
  constructor(private limit: () => number) {}
  async take(bytes: number, signal: AbortSignal, alive = () => {}) {
    while (bytes > 0) {
      signal.throwIfAborted()
      const rate = this.limit() * 1024
      if (!rate) return
      const now = performance.now()
      this.tokens = Math.min(rate / 4, this.tokens + ((now - this.last) * rate) / 1000)
      this.last = now
      const use = Math.min(bytes, this.tokens)
      bytes -= use
      this.tokens -= use
      if (bytes > 0) {
        alive()
        await delay(Math.min(200, Math.max(8, Math.ceil((bytes * 1000) / rate))), undefined, { signal })
      }
    }
  }
}
export async function freeSpace(folder: string) {
  const fs = await statfs(folder).catch(() => undefined)
  return fs && fs.blocks > 0 ? fs.bavail * fs.bsize : undefined
}
export async function reserveSpace(folder: string, bytes: number, minimum: number) {
  // 尚无预留和文件长度时无需查询卷容量，获得响应长度后仍按实际字节检查。
  if (bytes === 0 && minimum === 0) return
  const free = await freeSpace(folder)
  if (free !== undefined && free < bytes + minimum * 1048576)
    throw Object.assign(Error('space'), { code: 'ENOSPC' })
}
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
export async function readFormat(j: Job, file: string, confirmed?: IFormat): Promise<boolean> {
  if (j.kind === 'lyrics') return false
  try {
    let f = confirmed
    if (!f) {
      const { parseFile } = await import('music-metadata')
      const result = await parseFile(file, {
        skipCovers: true,
        duration: j.kind !== 'video' && !deliveredLevel(j.actualQuality)
      })
      f = result.format
    }
    j.codec = f.codec || f.container
    j.sampleRate = f.sampleRate
    j.bitDepth = f.bitsPerSample
    j.channels = f.numberOfChannels
    j.bitrate = f.bitrate && Math.round(f.bitrate)
    applyMeasuredRate(j)
    if (f.duration && Number.isFinite(f.duration)) j.duration = f.duration
    return true
  } catch {
    /* 其他解码器仍可能播放此处不支持的容器。 */
    return false
  }
}
export function betterQuality(before?: string, after?: string) {
  const a = deliveredLevel(before),
    b = deliveredLevel(after)
  return a !== undefined && b !== undefined && audioLevels.indexOf(b) > audioLevels.indexOf(a)
}
