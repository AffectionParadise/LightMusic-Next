import type { Local } from '../../shared/model'
import {
  audioRequests,
  canImproveAudio,
  compareAudio,
  deliveredLevel,
  type AudioLevel
} from '../../shared/quality'
import { qualityLabel } from './mediaInspection'
import { EmptyMediaLink } from './mediaPolicy'

// 仅用于能分档请求的同一首录音。拿到可用响应后才限时比较，选中流的信号不能在返回后过期。
export async function selectAudioStream<T extends { response: Response }>(
  track: Local,
  preferred: AudioLevel,
  signal: AbortSignal,
  open: (level: AudioLevel, signal: AbortSignal, attempted: Set<AudioLevel>) => Promise<T>,
  requests: readonly AudioLevel[] = audioRequests(track.source, preferred)
) {
  const attempted = new Set<AudioLevel>()
  let deadline = 0
  let best: T | undefined
  let selected: string | undefined
  const discard = (item?: T) => void item?.response.body?.cancel().catch(() => {})
  try {
    for (const level of requests) {
      if (attempted.has(level)) continue
      if (!canImproveAudio(level, selected, preferred)) break
      signal.throwIfAborted()
      // 每个候选独立取消。前一个候选胜出时，后续探测超时不能连带中断它的正文或续传。
      const remaining = deadline - Date.now()
      if (best && remaining <= 0) break
      const limit = new AbortController()
      const timer = best ? setTimeout(() => limit.abort(), remaining) : undefined
      const probe = best ? AbortSignal.any([signal, limit.signal]) : signal
      let next: T
      try {
        next = await open(level, probe, attempted)
      } catch (error) {
        signal.throwIfAborted()
        // 只有空地址或已失效的文件才视为缺档，不能忽略明确拒绝、试听或录音不符。
        if (
          error instanceof EmptyMediaLink ||
          (error instanceof Error && /^HTTP (404|410)$/.test(error.message))
        )
          continue
        if (!best) throw error
        break
      } finally {
        clearTimeout(timer)
      }
      if (probe.aborted) {
        discard(next)
        signal.throwIfAborted()
        break
      }
      const label = qualityLabel(track, next.response)
      if (!best || compareAudio(label, selected, preferred) > 0) {
        discard(best)
        best = next
        selected = label
      } else discard(next)
      const actual = deliveredLevel(selected)
      // 无法测量的响应不能证明降档，保留已经核验可用的文件。
      if (actual === preferred || actual === undefined) break
      deadline ||= Date.now() + 3200
    }
    if (!best) throw new EmptyMediaLink()
    return best
  } catch (error) {
    discard(best)
    throw error
  }
}
