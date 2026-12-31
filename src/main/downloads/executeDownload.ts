import type { WebContents } from 'electron'
import type { SourceLyrics } from '../../services/lyrics/sourceLyrics'
import { lyrics } from '../../services/online'
import type { Job, Local } from '../../shared/model'
import type { Library } from '../library/library'
import { checkFolder } from './directoryDownload'
import { lyricFile } from './downloadLyrics'
import { downloadRecording, type PlaybackContext } from './downloadRecording'
import type { TransferContext } from './downloadTransfer'
import { publishDownload } from './publishDownload'
import { reserveSpace } from './transferPolicy'

type Execution = {
  root: string
  dir: string
  track?: Local
  pausedMatches: WeakMap<Job, Local>
  playback?: PlaybackContext
  publishing: Set<string>
  coverWindow?: () => WebContents | undefined
}

// 单次执行绑定启动时的录音和目录，清理文件、交还槽位和重试仍由队列调度。
export async function executeDownload(lib: Library, transfer: TransferContext, execution: Execution) {
  const { job, signal, file } = transfer
  const { root, dir, track: t, pausedMatches, playback, publishing, coverWindow } = execution
  if (!t?.remote) throw Error('missing recording')
  signal.throwIfAborted()
  await checkFolder(root, job.subfolder, true)
  await reserveSpace(dir, 0, lib.s.prefs.downloadReserve)
  signal.throwIfAborted()
  let measured = false
  let ext: string
  let recording = t
  let source: SourceLyrics | undefined
  let embedded: Local | undefined
  if (job.kind === 'lyrics') {
    source = await lyrics(t, signal)
    if (!source) throw Error()
    const { bytes, format } = lyricFile(source, lib.s.prefs.verbatimTimeline)
    ext = '.' + format
    await file.write(bytes, signal)
    job.bytes = job.total = bytes.length
  } else {
    const original =
      job.upgradeOf &&
      lib.s.jobs.find(
        (j) =>
          j.id === job.upgradeOf &&
          (j.trackId || j.id) === t.id &&
          j.state === '已完成' &&
          j.integrity === 'ok'
      )
    const result = await downloadRecording(t, transfer, pausedMatches, playback, original || undefined)
    ext = result.ext
    recording = result.recording
    embedded = result.embedded
    measured = result.measured
  }
  await publishDownload(lib, {
    job, track: t, recording, source, embedded, ext, measured, file,
    signal, publishing, refresh: transfer.refresh, coverWindow
  })
}
