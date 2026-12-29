import { sameRecording } from '../../core/match'
import { belowPreference } from '../../core/playbackChoice'
import {
  alternativeBatches,
  expectedDuration,
  preferLosslessStream,
  qualityLabel,
  stream
} from '../../services/online'
import type { Local, Prefs } from '../../shared/model'
import { deliveredLevel, type AudioLevel } from '../../shared/quality'

export type DownloadUpgrade = {
  reference: Local
  playing?: Local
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
  refresh: () => void
) {
  const { playing } = plan
  // 部分目录仅在返回经验证的下载链接时提供时长。
  const seconds = plan.reference.duration || expectedDuration(response)
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds) || !plan.reference.album) return response
  const reference = plan.reference.duration ? plan.reference : { ...plan.reference, duration: seconds }
  const quality = prefs.downloadQuality
  let best = { response, track: reference }
  // 播放记录只提示查找方向，队列歌曲可能从未播放。
  const needsUpgrade = () => {
    const label = qualityLabel(reference, best.response)
    if (typeof quality === 'string') return deliveredLevel(label) !== quality
    return (
      belowPreference(label, quality) ||
      (quality >= 999000 && /^(?:MP3|AAC)$/.test(label))
    )
  }
  const check = async (track: Local) => {
    refresh()
    best = await preferLosslessStream(
      best,
      quality,
      signal,
      async (probe) => ({
        track,
        response: await stream(track, null, probe, quality, 'download', false, prefs.javaResolvers)
      }),
      reference
    )
  }
  if (!needsUpgrade()) return response
  if (playing) await check(playing)

  // 可播放的 FLAC 未必可下载。保持原流打开，仅核查该发行版中独立允许下载的副本。
  // 手选替代任务可能已有同级候选。
  if (needsUpgrade()) {
    refresh()
    // 组合搜索为空时须给纯标题查找留时间。与档位探测共用预算，避免逐来源多等完整一轮。
    const search = AbortSignal.any([signal, AbortSignal.timeout(8500)])
    // 按毫秒报告时长的来源可能排在多个整秒并列项之后。限制查找时间，不按排名丢弃精确录音。
    const deadline = Date.now() + 8500
    try {
      // 首个可播备选未必是最佳升级，明确升级时仍可用纯标题搜索结果。
      async function* batches() {
        if (plan.peers) {
          yield plan.peers
          if (!plan.continueSearch) return
        }
        yield* alternativeBatches(reference, search, 'download')
      }
      const checked = new Set<string>()
      for await (const batch of batches()) {
        const candidates = batch.filter(
          (candidate) =>
            !plan.tried?.has(candidate.id) &&
            candidate.source !== plan.candidate?.source &&
            candidate.source !== playing?.source &&
            candidate.source !== reference.source &&
            sameRecording(reference, candidate)
        )
        for (const candidate of candidates) {
          if (Date.now() >= deadline) break
          signal.throwIfAborted()
          if (checked.has(candidate.id)) continue
          checked.add(candidate.id)
          await check(candidate)
          if (!needsUpgrade()) break
        }
        if (!needsUpgrade() || Date.now() >= deadline) break
      }
    } catch {
      // 目录不可用时仍保留最佳有效响应。
      signal.throwIfAborted()
    }
  }
  if (best.response !== response) plan.used = best.track
  return best.response
}
