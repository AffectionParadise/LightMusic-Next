import { basename } from 'node:path'
import type { WebContents } from 'electron'
import type { Job, Local } from '../../shared/model'
import { lyricSources } from '../../shared/sources'
import type { SourceLyrics } from '../../services/lyrics/sourceLyrics'
import type { Library } from '../library/library'
import { downloadStem, type DownloadFile } from './downloadFiles'
import { downloadSidecar, embeddedText, publishLyrics } from './downloadLyrics'
import { tagDownload } from './downloadTags'
import { betterQuality, checksum, readFormat } from './transferPolicy'

type Publication = {
  job: Job
  track: Local
  recording: Local
  source?: SourceLyrics
  embedded?: Local
  ext: string
  measured: boolean
  file: DownloadFile
  signal: AbortSignal
  publishing: Set<string>
  refresh: () => void
  coverWindow?: () => WebContents | undefined
}

// 队列持有运行槽位和临时文件。此处只接收本次成功传输的结果，按标签、校验、发布、附属文件的次序提交。
export async function publishDownload(lib: Library, request: Publication) {
  const { job, track: t, recording, source, embedded, ext, file, signal, publishing, refresh, coverWindow } = request
  let { measured } = request
  const temp = file.path
  signal.throwIfAborted()
  const audio = !recording.video && job.kind !== 'video' && job.kind !== 'lyrics'
  const { downloadLyrics, embedLyrics, downloadSwitchAudioOnly, downloadLyricTracks } = lib.s.prefs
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
      job.reason = lib.s.prefs.language === 'en'
        ? 'No higher quality found. Original retained.'
        : '未取得更高音质，已保留原文件'
      return
    }
    if (audio && embedLyrics && lyricCandidates.length) {
      job.phase = 'lyrics'
      refresh()
      fetched = await downloadSidecar(lyricCandidates, signal, downloadLyrics && downloadLyricTracks)
      signal.throwIfAborted()
    }
    job.phase = 'tags'
    refresh()
    // 论坛可能直接提供内嵌目录文件，即使缺少专辑或封面也要保留帖子身份供取词。
    const details =
      recording === t && lib.s.prefs.downloadSwitchAudioOnly && embedded?.source === job.actualSource
        ? embedded
        : recording
    const lyric = audio && embedLyrics ? { text: embeddedText(fetched), written: false } : undefined
    const size = await tagDownload(temp, ext, t, signal, details, coverWindow?.(), 'all', lyric)
    if (lyric) job.embeddedLyrics = lyric.written
    // 播放、重新关联和移除都按发布时的文件大小核验。
    if (size !== undefined) {
      // 标签写入器已换入新文件，即使大小相同也要重读格式。
      measured = false
      job.bytes = job.total = size
    } else job.tagWarning = true
  }
  job.phase = 'verify'
  if (!measured) await readFormat(job, temp)
  signal.throwIfAborted()
  job.digest = await checksum(temp, signal)
  job.verifiedAt = Date.now()
  job.integrity = 'ok'
  const { downloadPattern } = lib.s.prefs
  const duplicate = job.upgradeOf ? 'rename' : lib.s.prefs.duplicate
  job.phase = 'publish'
  const target = await file.publishNamed(
    {
      base: downloadStem(downloadPattern, t),
      ext,
      duplicate,
      en: lib.s.prefs.language === 'en',
      withLyrics: downloadLyrics && lyricCandidates.length > 0,
      preferOriginal,
      publishing
    },
    signal
  )
  if (!target) {
    job.state = '已跳过'
    return
  }
  job.fileName = basename(target + ext)
  job.format = ext.slice(1)
  lib.published[job.id] = target + ext
  if (downloadLyrics && lyricCandidates.length) {
    // 媒体文件已提交，可选来源即使忽略取消也不得让队列一直停在 100%。
    job.phase = 'lyrics'
    refresh()
    const side = embedLyrics
      ? fetched
      : await downloadSidecar(lyricCandidates, signal, downloadLyricTracks)
    if (side) await publishLyrics(job, target, side, lib.s.prefs, signal, 'download')
    else job.lyricWarning = true
  } else if (source) {
    await publishLyrics(job, target, source, lib.s.prefs, signal, 'companions')
  }
  job.state = '已完成'
}
