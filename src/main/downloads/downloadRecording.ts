import { setTimeout as delay } from 'node:timers/promises'
import { rankSources, sameRecording } from '../../core/match'
import { downloadReference } from '../../services/media/downloadReference'
import { NotAvailable } from '../../services/media/mediaPolicy'
import { alternativeBatches } from '../../services/online'
import { canMatchDownload } from '../../shared/download'
import type { Job, Local } from '../../shared/model'
import { deliveredLevel, type AudioLevel } from '../../shared/quality'
import { sourceManifest } from '../../shared/sources'
import { ExhaustedDownload, reconnectDownload, retryDownload, sourceRefused } from './downloadIssue'
import { PrematureDownloadEnd } from './downloadBody'
import { ChangedRendition, forgetSelection, transfer, transferIdentity, type TransferContext } from './downloadTransfer'
import { missedPlayback, type DownloadUpgrade } from './downloadUpgrade'
import { readFormat } from './downloadInspection'

export type PlaybackContext = { duration: number; replacement?: Local; quality?: string }

// 播放记录只提供匹配线索。每个候选和每次重试都经传输层重新验证。
export async function downloadRecording(
  t: Local,
  request: TransferContext,
  pausedMatches: WeakMap<Job, Local>,
  context?: PlaybackContext,
  original?: Job
) {
  const { signal, job, file, checkpoint } = request
  const prefs = { ...request.prefs }
  if (job.kind === 'music' && job.requested) prefs.downloadQuality = job.requested as AudioLevel
  if (job.kind === 'video' && typeof job.requested === 'number') prefs.mvDownloadQuality = job.requested
  if (job.upgradeOf) prefs.downloadSwitch = true
  const transferContext = { ...request, prefs }
  let embedded: Local | undefined
  let recording = t
  let ext = ''
  let confirmed: Awaited<ReturnType<typeof transfer>>['format']
  const seconds = (original && original.duration) || context?.duration
  const known = !t.duration && seconds && seconds > 0 ? { ...t, duration: seconds } : t
  const reference =
    (job.matchOnly || prefs.downloadSwitch) && (canMatchDownload(known) || known.source === 'QQ')
      ? await downloadReference(known, signal, (item) => {
          embedded = item
        })
      : known
  const preferred = context?.replacement
  const programme = sourceManifest(reference.source)?.group === 'program'
  const automatic = prefs.downloadSwitch && canMatchDownload(reference, 'automatic')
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

  const write = async (track: Local, upgrade?: DownloadUpgrade) => {
    signal.throwIfAborted()
    await file.clear()
    job.phase = 'resolve'
    const result = await transfer(
      track,
      transferContext,
      upgrade,
      original?.actualSource === 'FS' && track === t ? original : undefined
    )
    ext = result.ext
    confirmed = result.format
    recording = upgrade?.used ?? track
  }

  const attempt = async (track: Local, upgrade?: DownloadUpgrade) => {
    let restarted = false
    let retrying: Local | undefined
    // 连接中断时重试同一录音，下次尝试由 transfer() 先校验已存前缀。
    for (let n = 0; ; n++) {
      try {
        if (n > 0) job.attempts = (job.attempts || 0) + 1
        await write(retrying ?? track, retrying ? undefined : upgrade)
        return
      } catch (e) {
        const selected = retrying ?? upgrade?.used ?? track
        if (
          signal.aborted &&
          job.bytes > 0 &&
          selected.id !== t.id &&
          selected.source === job.actualSource &&
          selected.remote
        ) {
          // 仅在内存中保留目录条目。用新对象避免复用解析器缓存的交付信息或权限。
          pausedMatches.set(job, { ...selected, remote: { ...selected.remote } })
        }
        signal.throwIfAborted()
        // 摘要不匹配则整个前缀失效，下次写入重新解析该录音并新建文件。
        if (e instanceof ChangedRendition && !restarted) {
          restarted = true
          continue
        }
        // 高档传输暂时断线时继续该录音，不能重新从最初的低档起步。
        const truncated = (upgrade?.used || job.checkpointBytes) && e instanceof PrematureDownloadEnd
        if (n < prefs.connectionRetries && (reconnectDownload(e) || truncated)) {
          retrying = upgrade?.used
          const backoff = Math.min(1200, 150 * 2 ** n)
          // 传输返回前已等到写流关闭和断点保存。只清理本次持有的临时文件，再等待剩余间隔。
          if (truncated) await file.clear()
          const wait = truncated ? Math.ceil(e.detectedAt + backoff - performance.now()) : backoff
          if (wait > 0) await delay(wait, undefined, { signal })
          continue
        }
        if (upgrade?.used && (e instanceof NotAvailable || retryDownload(e))) {
          tried.add(upgrade.used.id)
          forgetSelection(job)
          retrying = undefined
          upgrade = undefined
          continue
        }
        throw e
      }
    }
  }

  const tryMatch = async (candidate: Local, peers?: Local[]) => {
    if (tried.has(candidate.id)) return false
    tried.add(candidate.id)
    signal.throwIfAborted()
    try {
      const upgrade = sameRecording(reference, candidate)
        ? {
            reference, candidate, peers, tried, continueSearch: !!job.upgradeOf,
            playbackQuality: candidate.id === eligible?.id ? context?.quality : undefined
          }
        : undefined
      await attempt(candidate, upgrade)
      return true
    } catch (failure) {
      signal.throwIfAborted()
      if (sourceRefused(failure) || retryDownload(failure)) return false
      throw failure
    }
  }
  const match = async (exactOnly = false) => {
    const accepts = (candidate: Local) => !exactOnly || sameRecording(reference, candidate)
    if (eligible && accepts(eligible) && (await tryMatch(eligible))) return true
    for await (const batch of alternativeBatches(reference, signal, 'download')) {
      for (const candidate of batch) {
        if (accepts(candidate) && (await tryMatch(candidate, batch))) return true
      }
    }
    signal.throwIfAborted()
    return false
  }
  // 暂停的自动升级可能来自其他来源，即使进程重启也须先重新找到获准的录音，再找最佳新候选。
  const resumeMatch = async () => {
    const provider = job.actualSource
    const paused = pausedMatches.get(job)
    pausedMatches.delete(job)
    if (!provider || !(job.matchOnly || automatic)) return false
    // 缺少可靠校验标识（如只有弱 ETag）时仍可使用已选录音，从头重新打开。
    if (!job.checkpointBytes || !checkpoint) {
      if (
        paused?.source === provider &&
        (job.matchOnly || sameRecording(reference, paused)) &&
        rankSources(reference, [paused]).length > 0
      )
        return tryMatch(paused, [paused])
      return false
    }
    if (!(await checkpoint.range()) || checkpoint.matches(transferIdentity(t, prefs.downloadQuality, provider)))
      return false
    const accepts = (candidate: Local) =>
      candidate.source === provider &&
      checkpoint.matches(transferIdentity(candidate, prefs.downloadQuality, provider)) &&
      (job.matchOnly || sameRecording(reference, candidate))
    // 暂停期间搜索顺序可能改变。采用旧字节前重新校验录音、授权和文件版本。
    if (paused && accepts(paused) && rankSources(reference, [paused]).length > 0)
      return tryMatch(paused, [paused])
    if (eligible && accepts(eligible)) return tryMatch(eligible, [eligible])
    for await (const batch of alternativeBatches(reference, signal, 'download')) {
      const candidate = batch.find(accepts)
      if (candidate) return tryMatch(candidate, [candidate])
    }
    return false
  }
  const resumedMatch = await resumeMatch()
  if (job.matchOnly) {
    if (!resumedMatch && !(await match())) throw Error('no matching download')
  } else if (!resumedMatch) {
    const playing = eligible && sameRecording(reference, eligible) ? eligible : undefined
    const playbackQuality = !preferred || playing ? context?.quality : undefined
    const upgrade: DownloadUpgrade | undefined = prefs.downloadSwitch && canMatchDownload(reference)
      ? { reference, playing, playbackQuality }
      : !preferred && playbackQuality && !t.video && !t.path
        ? { reference, playbackQuality, peers: [] }
        : undefined
    try {
      await attempt(t, upgrade)
    } catch (error) {
      signal.throwIfAborted()
      tried.add(t.id)
      if (!automatic) throw error
      const refused = sourceRefused(error)
      if (!refused && !retryDownload(error)) throw error
      // 已知发行版时精确匹配。目录信息不全时仍可经 rankSources 按署名和时长或专辑匹配。
      const exact = (refused || programme) && reference.duration > 0 && !!reference.album
      if (!(await match(exact || !!job.upgradeOf))) {
        if (error instanceof NotAvailable && error.detail === 'qq-address')
          throw new ExhaustedDownload(error.detail, error.vkeysCode)
        throw error
      }
    }
  }
  // 时长检查已有结果就直接复用。只有升级和播放档位比较需要提前测量，其余随发布摘要一起读取。
  const compare = !!job.upgradeOf || !!context?.quality
  const needsRate = !deliveredLevel(job.actualQuality) || (!!job.resumedBytes && ext === '.flac')
  const measured = !recording.video && (!!confirmed || (compare && needsRate)) &&
    await readFormat(job, file.path, confirmed)
  if (missedPlayback(job.actualQuality, prefs.downloadQuality, context?.quality))
    job.higherPlaybackQuality = context?.quality
  return { ext, recording, embedded, measured }
}
