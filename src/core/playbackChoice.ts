import type { Local } from '../shared/model'
import {
  audioLevels,
  qualityMark,
  qualityMarks,
  qualityType,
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
  requirePreferred = false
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
      // Prefer the requested tier, then the closest one. Break an equal distance
      // in favour of the higher tier. Unknown streams remain usable as a last resort.
      const distance = 2 * Math.abs(diff) + Number(diff < 0)
      if (!best || distance < best.distance || (distance === best.distance && index < best.index))
        best = { track, distance, index }
      if (!distance) done.abort()
      else grace ??= setTimeout(() => done.abort(), 2500)
    }
  }
  try {
    await Promise.all([worker(), worker()])
    return best?.track
  } finally {
    clearTimeout(grace)
  }
}
