import type { Local } from '../shared/model'
import {
  audioLevels,
  audioRequests,
  canImproveAudio,
  compareAudio,
  deliveredLevel,
  qualityMark,
  qualityMarks,
  qualityWaitMs,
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
  probe: (candidate: Local, signal: AbortSignal) => Promise<string | undefined>,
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
  let best: { track: Local; label: string; index: number } | undefined
  let grace: ReturnType<typeof setTimeout> | undefined
  async function worker() {
    while (!pending.aborted && next < order.length) {
      const index = next++
      const track = order[index].t
      let label: string | undefined
      try {
        label = await probe(track, pending)
      } catch {
        continue
      }
      if (pending.aborted) return
      if (label === undefined) continue
      const actual = deliveredLevel(label)
      if (requirePreferred && (actual === undefined || audioLevels.indexOf(actual) < target)) continue
      const difference = compareAudio(label, best?.label, level)
      if (!best || difference > 0 || (difference === 0 && index < best.index))
        best = { track, label, index }
      if (actual === level) done.abort()
      else grace ??= setTimeout(() => done.abort(), qualityWaitMs(best.label, level, graceMs))
    }
  }
  try {
    await Promise.all([worker(), worker()])
    return best?.track
  } finally {
    clearTimeout(grace)
  }
}

// 同组先比首选档，再比缺档时的备选。预热和跳转沿用交付最佳版本的请求，空地址不算可播放。
export async function chooseRendition(
  group: Local[],
  preferred: AudioLevel,
  signal: AbortSignal,
  probe: (track: Local, signal: AbortSignal, request: AudioLevel) => Promise<string | undefined>,
  upgrade: boolean,
  current?: string
) {
  const target = audioLevels.indexOf(preferred)
  const lossless = target >= audioLevels.indexOf(999000)
  const enhanced = typeof preferred === 'string'
  const upgrading = upgrade && !!current
  const first = (t: Local) => (enhanced ? (audioRequests(t.source, preferred)[0] ?? preferred) : preferred)
  const eligible = new Set(group)
  // 数字档先查可改善的中间档，避免慢速增强档挤掉 HQ。要求严格达标时仍优先核验更高档。
  const intermediate = audioLevels.slice(1, target).toReversed()
  const higher = lossless ? audioLevels.slice(target + 1) : []
  // 故障恢复和预加载没有可保留的原轨，最后还可以尝试独立的普通档。
  const lowest = !upgrade && preferred !== 128000 ? [128000 as const] : []
  const requests = enhanced
    ? [preferred, ...audioLevels.toReversed().filter((level) => level !== preferred)]
    : upgrade && !upgrading
      ? [preferred, ...higher, ...intermediate]
      : [preferred, ...intermediate, ...higher, ...lowest]
  let best: { track: Local; request: AudioLevel } | undefined
  let selected: string | undefined
  let budget = signal
  for (const request of requests) {
    if (budget.aborted || deliveredLevel(selected) === preferred) break
    const initial = request === preferred
    if (!initial && !canImproveAudio(request, selected ?? (upgrading ? current : undefined), preferred))
      continue
    const batch = initial
      ? group
      : group.filter(
          (t) => eligible.has(t) && first(t) !== request && sourceLevels(t.source).includes(request)
        )
    if (!batch.length) continue
    const labels = new Map<Local, string>()
    const track = await choosePlayback(
      batch,
      preferred,
      budget,
      async (item, attempt) => {
        try {
          const label = await probe(item, attempt, initial ? first(item) : request)
          // 低于或等于当前播放的结果不能接管，也不能让仍在探测的候选提前进入倒计时。
          if (upgrading && !improvesPlayback(current, label, preferred)) return
          if (label !== undefined) labels.set(item, label)
          return label
        } catch (error) {
          // 明确拒绝或探测出错不能视为缺档。
          if (!attempt.aborted) eligible.delete(item)
          throw error
        }
      },
      upgrade && !current,
      initial && lossless && !upgrading ? 6500 : 2500
    )
    if (!track) continue
    const label = labels.get(track)
    const tier = deliveredLevel(label)
    // 升级与目录搜索、解码预热共用截止时间，已命中更好版本时给接管留出时间。
    if (!best) {
      const wait = qualityWaitMs(label, preferred, upgrading ? 1500 : 3200)
      budget = AbortSignal.any([signal, AbortSignal.timeout(wait)])
    }
    if (!best || compareAudio(label, selected, preferred) > 0) {
      best = { track, request: initial ? first(track) : request }
      selected = label
    }
    if (!enhanced && tier !== undefined && !belowPreference(label, preferred)) break
  }
  return best
}
