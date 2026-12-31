import { createHash } from 'node:crypto'
import { dirname } from 'node:path'
import type { SourceLyrics, LyricAsset } from '../../services/lyrics/sourceLyrics'
import { lyrics } from '../../services/online'
import type { Job, Local, Prefs } from '../../shared/model'
import { tagLength } from '../../shared/tags'
import { optionalAsset } from './downloadBody'
import { DownloadFile } from './downloadFiles'
import { supplementLyrics } from './supplementLyrics'

// 沿用自动改名后的最终音频或歌词主文件名。伴随文件失败或取消时不得替换已有文件。
async function publishSidecar(
  stem: string,
  asset: LyricAsset,
  signal: AbortSignal,
  track?: 'trans' | 'roma'
) {
  const part = new DownloadFile(dirname(stem))
  try {
    signal.throwIfAborted()
    await part.write(asset.bytes, signal)
    const suffix = track ? track + '.' + asset.format : asset.format
    await part.publish(stem + '.' + suffix, signal)
    return {
      suffix,
      bytes: asset.bytes.length,
      sha256: createHash('sha256').update(asset.bytes).digest('hex')
    }
  } catch {
    // 目标已存在或发布失败时，不能将不属于本次任务的文件记入清单。
    return undefined
  } finally {
    await part.clear().catch(() => {})
  }
}

const lineTime = /\[\d+:\d+/
const withoutWordTimes = (text: string) => text.replace(/<-?\d+,-?\d+>/g, '')

export function embeddedText(source?: SourceLyrics) {
  const text = source && withoutWordTimes(source.lyric).replaceAll('\r\n', '\n').trim()
  return text && !text.includes('\0') && text.length <= tagLength('lyrics') ? text : ''
}

export function lyricFile(source: SourceLyrics, verbatim: boolean): LyricAsset {
  if (verbatim || !lineTime.test(source.lyric)) return source.native
  return { format: 'lrc', bytes: Buffer.from(withoutWordTimes(source.lyric)) }
}

// 共用十秒预算，补充内容不可用时不得丢失已有可用歌词或阻塞下载队列。
export async function downloadSidecar(candidates: Local[], control: AbortSignal, auxiliary: boolean) {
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

export async function publishLyrics(
  job: Job,
  stem: string,
  source: SourceLyrics,
  prefs: Prefs,
  signal: AbortSignal,
  mode: 'download' | 'repair' | 'companions'
) {
  const remember = (entry: Awaited<ReturnType<typeof publishSidecar>>) => {
    if (!entry) return
    job.lyricFiles = [...(job.lyricFiles ?? []).filter(r => r.suffix !== entry.suffix), entry]
  }
  if (mode !== 'companions') {
    const asset = lyricFile(source, prefs.verbatimTimeline)
    const primary = await publishSidecar(stem, asset, signal)
    remember(primary)
    if (primary) job.lyricFormat = asset.format
    // 修复可以只补缺失的译文或罗马音，新增下载不得混用同名歌词。
    else if (mode === 'download') {
      job.lyricWarning = true
      return
    }
  }
  if (signal.aborted) return
  // 主歌词成功后，最多三个不同后缀的附属文件独立写入。按选择顺序登记并等待全部清理。
  const companions: ReturnType<typeof publishSidecar>[] = []
  if (prefs.downloadLyricTracks) {
    for (const key of ['trans', 'roma'] as const) {
      let asset = source.tracks[key]
      // 仅按行导出会替代原生容器，此时将内嵌轨道另存，原生伴随文件保持不变。
      if (!asset && !prefs.verbatimTimeline && lineTime.test(source.lyric)) {
        const text = key === 'trans' ? source.translation : source.roman
        if (text?.trim()) {
          const lines = withoutWordTimes(text)
          asset = { format: lineTime.test(lines) ? 'lrc' : 'txt', bytes: Buffer.from(lines) }
        }
      }
      if (asset) companions.push(publishSidecar(stem, asset, signal, key))
    }
  }
  if (
    prefs.verbatimTimeline &&
    prefs.lyricLrcCopy &&
    source.native.format !== 'lrc' &&
    lineTime.test(source.lyric)
  ) {
    companions.push(publishSidecar(stem, lyricFile(source, false), signal))
  }
  for (const entry of await Promise.all(companions)) remember(entry)
}
