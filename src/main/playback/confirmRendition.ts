import { belowPreference, chooseRendition, improvesPlayback } from '../../core/playbackChoice'
import type { Local } from '../../shared/model'
import { deliveredLevel, type AudioLevel } from '../../shared/quality'

type Choice = { track: Local; request: AudioLevel }
type Probe = (track: Local, signal: AbortSignal, level: AudioLevel) => Promise<string | undefined>
type Ready = { label?: string; cancel: () => void }

// 探测与真正解码是两次读取。首选失效或降档时，先检查同组其他录音，再交给播放会话。
export async function confirmRendition<T extends Ready>(
  group: Local[],
  preferred: AudioLevel,
  signal: AbortSignal,
  probe: Probe,
  current: string | undefined,
  prepare: (choice: Choice) => Promise<T | undefined>
) {
  const remaining = [...group]
  // 只复用本轮已经完成的测量。未完成就被取消的探测不算失败，下一个候选仍可继续核验。
  const measurements = new Map<Local, Map<AudioLevel, string | undefined>>()
  const measure: Probe = async (track, attempt, level) => {
    const known = measurements.get(track) ?? new Map<AudioLevel, string | undefined>()
    if (known.has(level)) return known.get(level)
    const label = await probe(track, attempt, level)
    attempt.throwIfAborted()
    known.set(level, label)
    measurements.set(track, known)
    return label
  }
  let reserve: { choice: Choice; label: string } | undefined
  let held: T | undefined
  try {
    while (remaining.length) {
      signal.throwIfAborted()
      const floor = reserve?.label ?? current
      const choice = await chooseRendition(remaining, preferred, signal, measure, !!floor, floor)
      signal.throwIfAborted()
      if (!choice) break
      remaining.splice(remaining.indexOf(choice.track), 1)
      // 只有一个备用解码器。确认有更好的候选后才释放就绪的版本，失败时可以按原请求重开一次。
      held?.cancel()
      held = undefined
      held = await prepare(choice)
      signal.throwIfAborted()
      if (!held) continue
      const actual = held.label
      if (reserve && !improvesPlayback(reserve.label, actual, preferred)) {
        held.cancel()
        held = undefined
        continue
      }
      const expected = deliveredLevel(measurements.get(choice.track)?.get(choice.request))
      if (!actual || !expected || !belowPreference(actual, expected) || !belowPreference(actual, preferred))
        return { choice, ready: held }
      reserve = { choice, label: actual }
    }
    if (!reserve) return
    held ??= await prepare(reserve.choice)
    signal.throwIfAborted()
    if (held) return { choice: reserve.choice, ready: held }
  } catch (error) {
    held?.cancel()
    throw error
  }
}
