import type { Local } from '../shared/model'
import {
  audioLevels,
  qualityMark,
  qualityMarks,
  qualityType,
  sourceLevels,
  streamTier,
  type AudioLevel
} from '../shared/quality'

// 缺少音质实测值不能证明降级。
export function belowPreference(label: string | undefined, level: AudioLevel) {
  const actual = streamTier(label)
  return !!actual && qualityMarks.indexOf(actual) < audioLevels.indexOf(level)
}

// 目录只给出音质上限，实际取流可能不同。依次尝试满足要求、上限未知、确定较低的来源。
function ceiling(t: Local, target: number) {
  const mark = qualityMark({
    ...t,
    qualityType: qualityType(t.qualityType) ?? qualityType(t.remote?.qualityType)
  })
  if (!mark) return 1
  const level = qualityMarks.indexOf(mark)
  return level >= target ? 0 : 1 + target - level
}

// 仅同匹配分的录音分到一组。检查同组候选时保留首个可播备选，避免慢解析阻塞。
export async function choosePlayback(
  group: Local[],
  level: AudioLevel,
  signal: AbortSignal,
  probe: (candidate: Local, signal: AbortSignal) => Promise<string>,
  requirePreferred = false,
  graceMs = 2500
) {
  const target = audioLevels.indexOf(level)
  const order = group
    .map((t) => ({ t, priority: ceiling(t, target) }))
    .sort((a, b) => a.priority - b.priority)
  const done = new AbortController()
  const pending = AbortSignal.any([signal, done.signal])
  let next = 0
  let best: { track: Local; distance: number; index: number } | undefined
  let grace: ReturnType<typeof setTimeout> | undefined
  async function worker() {
    while (!pending.aborted && next < order.length) {
      const index = next++
      const track = order[index].t
      let label: string
      try {
        label = await probe(track, pending)
      } catch {
        continue
      }
      if (pending.aborted) return
      const actual = streamTier(label)
      const diff = actual ? qualityMarks.indexOf(actual) - target : Infinity
      if (requirePreferred && (!actual || diff < 0)) continue
      // 已验证的高档优先于任何降级，仅在已测候选均不可播时才用未测流。
      const distance = diff < 0 ? audioLevels.length - diff : diff
      if (!best || distance < best.distance || (distance === best.distance && index < best.index))
        best = { track, distance, index }
      if (!distance) done.abort()
      else grace ??= setTimeout(() => done.abort(), graceMs)
    }
  }
  try {
    await Promise.all([worker(), worker()])
    return best?.track
  } finally {
    clearTimeout(grace)
  }
}

// 部分来源请求更高音质才返回 SQ。同组均未命中目标档后再试不同高档，预热和跳转须沿用返回的录音请求。
export async function chooseRendition(
  group: Local[],
  preferred: AudioLevel,
  signal: AbortSignal,
  probe: (track: Local, signal: AbortSignal, request: AudioLevel) => Promise<string>,
  upgrade: boolean
) {
  const target = audioLevels.indexOf(preferred)
  const lossless = target >= audioLevels.indexOf(999000)
  const downgraded = new Set<Local>()
  const first = await choosePlayback(
    group,
    preferred,
    signal,
    async (item, attempt) => {
      const label = await probe(item, attempt, preferred)
      if (!streamTier(label) || belowPreference(label, preferred)) downgraded.add(item)
      return label
    },
    upgrade,
    lossless ? 6500 : 2500
  )
  const fallback = first && { track: first, request: preferred }
  if (!lossless || (first && !downgraded.has(first))) return fallback
  for (const level of audioLevels.slice(target + 1)) {
    if (signal.aborted) break
    const eligible = group.filter((t) => downgraded.has(t) && sourceLevels(t.source).includes(level))
    if (!eligible.length) continue
    const better = await choosePlayback(
      eligible,
      preferred,
      signal,
      (t, attempt) => probe(t, attempt, level),
      true
    )
    if (better) return { track: better, request: level }
  }
  return fallback
}
