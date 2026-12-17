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

// A missing quality measurement is not evidence of a downgrade.
export function belowPreference(label: string | undefined, level: AudioLevel) {
  const actual = streamTier(label)
  return !!actual && qualityMarks.indexOf(actual) < audioLevels.indexOf(level)
}

// The catalogue lists a ceiling, not the stream the provider will actually return.
// Try capable sources first, then unknown ceilings, then known lower tiers.
function ceiling(t: Local, target: number) {
  const mark = qualityMark({
    ...t,
    qualityType: qualityType(t.qualityType) ?? qualityType(t.remote?.qualityType)
  })
  if (!mark) return 1
  const level = qualityMarks.indexOf(mark)
  return level >= target ? 0 : 1 + target - level
}

// A group contains only recordings with the same match score. Keep the first
// playable fallback while checking peers, without blocking on a slow resolver.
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
      // A verified higher tier beats every downgrade. Use an unmeasured
      // stream only when none of the measured alternatives are playable.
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

// A provider may deliver SQ only when asked for a higher rendition. Retry
// distinct higher requests only after all peers missed the requested tier.
// The returned request must follow the recording through warm-up and seeks.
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
