import type { FoliaFeatures } from '../core/foliaAnalysis'
import type { BeatSettings } from '../shared/effectProfiles'

// A structural view of Folia's registry. The actual definitions, including
// parts and retirement flags, come from the bundled mode, never from a preset.
type Effect = {
  id: string
  source: 'beats' | 'drums' | 'stems'
  parts?: readonly { key: string }[]
  retired?: boolean
}

export function stageBeatEffects(
  effects: readonly Effect[] | undefined,
  analysis: FoliaFeatures | undefined,
  settings: BeatSettings = {},
  visible?: (id: string) => boolean
) {
  const strengths: Record<string, number> = {}
  const beats = !!analysis?.beatTimes?.length
  const drums = !!analysis?.drums?.length
  const stems = drums || !!analysis?.vocals?.levels.length
  let clockStrength = 0
  for (const { id, source, parts, retired } of effects ?? []) {
    if (retired || settings[id]?.on === false || (visible && !visible(id))) continue
    if (!(source === 'beats' ? beats : source === 'drums' ? drums : stems)) continue
    const value = settings[id]
    strengths[id] = value?.strength ?? 1
    // Hanabi rescales a shared envelope per effect. A muted first effect
    // must not erase the envelope still needed by the second one.
    if (source === 'beats') clockStrength = Math.max(clockStrength, strengths[id])
    for (const part of parts ?? []) {
      // Folia's beatEffectPartId format. An explicit zero still means on.
      strengths[id + ':' + part.key] = value?.parts?.[part.key] ?? 1
    }
  }
  return { strengths, clockStrength, active: Object.keys(strengths).length > 0 }
}
