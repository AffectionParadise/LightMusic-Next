import type { Local } from '../shared/model'
import {
  audioLevels,
  deliveredLevel,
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

// 音质升级只接管确实高于当前播放的版本。首选档位缺失时，允许使用更高的中间档位。
export function improvesPlayback(
  current: string | undefined,
  next: string | undefined,
  preferred: AudioLevel
) {
  const tier = deliveredLevel(next)
  return tier !== undefined && belowPreference(current, preferred) && belowPreference(current, tier)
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
  upgrade: boolean,
  current?: string
) {
  const target = audioLevels.indexOf(preferred)
  const lossless = target >= audioLevels.indexOf(999000)
  const upgrading = upgrade && !!current
  const eligible = new Set(group)
  // 已有可播原轨时先核对中间档，避免增强档探测超时或失败导致漏掉可用的 HQ。
  // 部分来源请求更高档才返回无损，仍需比较同一录音的这些版本。
  const intermediate = [320000, 192000] as const
  const higher = audioLevels.slice(target + 1)
  const requests = upgrading
    ? [preferred, ...intermediate.filter(level => typeof preferred === 'string' || level < preferred), ...(lossless ? higher : [])]
    : lossless ? [preferred, ...higher] : [preferred]
  let best: { track: Local; request: AudioLevel } | undefined
  let selected: string | undefined
  let budget = signal
  for (const request of requests) {
    if (budget.aborted || deliveredLevel(selected) === preferred) break
    const initial = request === preferred
    if (!initial && upgrading && !belowPreference(selected ?? current, request))
      continue
    const batch = initial
      ? group
      : group.filter(
          (t) => eligible.has(t) && sourceLevels(t.source).includes(request)
        )
    if (!batch.length) continue
    const labels = new Map<Local, string>()
    const track = await choosePlayback(
      batch,
      preferred,
      budget,
      async (item, attempt) => {
        try {
          const label = await probe(item, attempt, request)
          labels.set(item, label)
          return label
        } catch (error) {
          // 明确拒绝或探测出错不能视为缺档。
          eligible.delete(item)
          throw error
        }
      },
      !upgrading && (upgrade || !initial),
      initial && lossless && !upgrading ? 6500 : 2500
    )
    if (!track) continue
    const label = labels.get(track)
    const tier = deliveredLevel(label)
    if (upgrading && !improvesPlayback(current, label, preferred)) continue
    // 升级与目录搜索、解码预热共用截止时间，已命中更好版本时给接管留出时间。
    if (upgrading && !best) budget = AbortSignal.any([signal, AbortSignal.timeout(1500)])
    if (!best || (tier !== undefined && (!upgrading || belowPreference(selected, tier)))) {
      best = { track, request }
      selected = label
    }
    if (tier !== undefined && !belowPreference(label, preferred)) break
  }
  return best
}
