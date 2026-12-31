import { sameRecording } from '../../core/match'
import { belowPreference } from '../../core/playbackChoice'
import { missingAudioLevel } from '../../services/media/mediaPolicy'
import { alternativeBatches } from '../../services/online'
import { expectedDuration } from '../../services/media/responseStream'
import { qualityLabel } from '../../services/media/mediaInspection'
import { stream } from '../../services/media/onlineStream'
import type { Local, Prefs } from '../../shared/model'
import { belowHqTarget, compareAudio, deliveredLevel, qualityTiming, type AudioLevel } from '../../shared/quality'
import { sourceRefused } from './downloadIssue'

export type DownloadUpgrade = {
  reference: Local
  playing?: Local
  playbackQuality?: string
  usedLevel?: AudioLevel
  usedTransfer?: object
  // 恢复任务和明确指定的替代请求已有独立下载候选。
  candidate?: Local
  peers?: Local[]
  continueSearch?: boolean
  tried?: Set<string>
  used?: Local
}

// 同档位码率估算偏低或用户主动降低下载档位，都不能证明未达到目标音质。
export function missedPlayback(label: string | undefined, preference: AudioLevel, playback?: string) {
  const measured = deliveredLevel(playback)
  return measured !== undefined && belowPreference(label, preference) && belowPreference(label, measured)
}

export async function improveDownload(
  response: Response,
  plan: DownloadUpgrade,
  prefs: Prefs,
  signal: AbortSignal,
  refresh: () => void,
  resume?: { track: Local; level: AudioLevel }
) {
  const { playing } = plan
  delete plan.used
  delete plan.usedLevel
  delete plan.usedTransfer
  const seconds = plan.reference.duration || expectedDuration(response)
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return response
  const reference = plan.reference.duration ? plan.reference : { ...plan.reference, duration: seconds }
  const original = plan.candidate ?? reference
  const quality = prefs.downloadQuality
  let best = { response, track: original, level: quality, label: qualityLabel(reference, response), owner: {} }
  const needsUpgrade = () => typeof quality === 'string'
    ? deliveredLevel(best.label) !== quality
    : belowPreference(best.label, quality) || (quality >= 999000 && /^(?:MP3|AAC)$/.test(best.label))
  if (!needsUpgrade()) return response
  const discard = (r: Response) => void r.body?.cancel().catch(() => {})
  const checked = new Set([reference.id, original.id])
  const refused = new Set<Local['source']>()
  const active = new Set<AbortController>()
  const deadline = Date.now() + Math.min(8500, prefs.mediaTimeout * 1000)
  const available = () => !signal.aborted && Date.now() < deadline && needsUpgrade()

  // 查询与传输分开计时。已选响应保留任务取消信号，不能随比较时限或其他候选一起失效。
  async function check(track: Local, level: AudioLevel) {
    if (!available() || refused.has(track.source)) return
    refresh()
    const control = new AbortController()
    active.add(control)
    const wait = Math.min(deadline - Date.now(), belowHqTarget(best.label, quality) ? qualityTiming.lookup : 3200)
    const timer = setTimeout(() => control.abort(), wait)
    const probe = AbortSignal.any([signal, control.signal])
    try {
      // 各候选单独绑定续传状态，不能让迟到的低档覆盖胜出文件的实际请求和校验标识。
      const owner = {}
      const next = await stream(track, null, probe, level, 'download', false, prefs.javaResolvers, undefined, owner)
      const label = qualityLabel(reference, next)
      if (probe.aborted || compareAudio(label, best.label, quality) <= 0) discard(next)
      else {
        discard(best.response)
        best = { response: next, track, level, label, owner }
        if (!needsUpgrade()) {
          for (const other of active) if (other !== control) other.abort()
        }
      }
    } catch (error) {
      signal.throwIfAborted()
      if (!missingAudioLevel(error) && sourceRefused(error)) refused.add(track.source)
    } finally {
      clearTimeout(timer)
      active.delete(control)
    }
  }

  // 播放只提示具体档位。按下载偏好重新申请该档，不复用播放权限或播放器的响应。
  async function checkPlaying() {
    if (playing && playing.id !== original.id) {
      if (!sameRecording(reference, playing)) return
      checked.add(playing.id)
      await check(playing, quality)
    }
    const tier = deliveredLevel(plan.playbackQuality)
    if (tier === resume?.level && (playing ?? original).id === resume?.track.id) return
    if (tier !== undefined && tier !== quality && missedPlayback(best.label, quality, plan.playbackQuality) &&
        (typeof quality === 'string' || (typeof tier === 'number' && tier < quality)))
      await check(playing ?? original, tier)
  }

  async function* batches() {
    if (plan.peers) {
      yield plan.peers
      if (!plan.continueSearch) return
    }
    const search = AbortSignal.any([signal, AbortSignal.timeout(Math.max(1, deadline - Date.now()))])
    yield* alternativeBatches(reference, search, 'download')
  }

  try {
    // 服务端可能把范围请求改成低档整文件。按上次实测的档位重新申请，不能带上旧文件的校验头。
    if (resume) await check(resume.track, resume.level)
    await checkPlaying()
    if (reference.album && available()) {
      refresh()
      for await (const batch of batches()) {
        // 同平台可能有多个独立发行编号。每个编号只核对一次，明确拒绝后停止该平台。
        let cursor = 0
        async function worker() {
          while (available() && cursor < batch.length) {
            const track = batch[cursor++]
            if (checked.has(track.id) || plan.tried?.has(track.id) || !sameRecording(reference, track)) continue
            checked.add(track.id)
            await check(track, quality)
          }
        }
        // 快速命中时不额外打开文件。慢源占用第一条线路时，允许下一条精确匹配先完成。
        const first = worker()
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
          await Promise.race([first, new Promise<void>(resolve => { timer = setTimeout(resolve, 250) })])
          await Promise.all([first, worker()])
        } finally {
          clearTimeout(timer)
        }
        if (!available()) break
      }
    }
  } catch {
    // 目录错误不影响已验证的下载流。
  }
  if (signal.aborted) {
    discard(best.response)
    signal.throwIfAborted()
  }
  if (best.response !== response) {
    plan.used = best.track
    plan.usedLevel = best.level
    plan.usedTransfer = best.owner
  }
  return best.response
}
