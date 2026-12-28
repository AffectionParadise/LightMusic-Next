import {
  audioLevels,
  deliveredLevel,
  sourceLevels,
  type AudioLevel,
  type SourceProbe,
  type VerifiedQuality
} from '../shared/quality'

// 来源可跳档或静默降级。逐个核对不同请求，每个实测档保留一个可重放请求，优先原档请求。
export async function inspectSourceQuality(
  source: string | undefined,
  signal: AbortSignal,
  probe: (level: AudioLevel, signal: AbortSignal) => Promise<string>
): Promise<SourceProbe | undefined> {
  const found = new Map<AudioLevel, VerifiedQuality>()
  let unknown: Pick<SourceProbe, 'level' | 'label'> | undefined
  const levels = [...sourceLevels(source)]
  async function worker() {
    while (!signal.aborted) {
      const level = levels.shift()
      if (level === undefined) return
      try {
        const attempt = AbortSignal.any([signal, AbortSignal.timeout(4500)])
        const label = await probe(level, attempt)
        if (attempt.aborted) continue
        const tier = deliveredLevel(label)
        if (tier === undefined) {
          // 可播但档位无法测量的流允许切换，不能标为特定音质。
          unknown ??= { level, label: label || '—' }
          continue
        }
        const previous = found.get(tier)
        if (
          !previous ||
          level === tier ||
          (previous.level !== tier && audioLevels.indexOf(level) < audioLevels.indexOf(previous.level))
        )
          found.set(tier, { level, tier, label })
      } catch {
        // 某档失败不代表其余档位也失败。
      }
    }
  }
  await Promise.all([worker(), worker()])
  const verified = [...found.values()].sort(
    (a, b) => audioLevels.indexOf(b.tier) - audioLevels.indexOf(a.tier)
  )
  const best = verified[0] ?? unknown
  if (best) return { level: best.level, label: best.label, verified }
}
