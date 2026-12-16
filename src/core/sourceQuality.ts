import {
  audioLevels,
  deliveredLevel,
  sourceLevels,
  type AudioLevel,
  type SourceProbe,
  type VerifiedQuality
} from '../shared/quality'

// Providers can skip tiers or silently downgrade. Check every distinct request,
// keep one replayable request per observed tier and prefer its native request.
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
          // A playable stream without a measurable tier may still be switched
          // to, but cannot be advertised as a particular quality.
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
        // Failure at one level says nothing about the remaining renditions.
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
