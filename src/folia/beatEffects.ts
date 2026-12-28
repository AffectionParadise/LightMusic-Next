import type { FoliaFeatures } from '../core/foliaAnalysis'
import type { BeatSettings } from '../shared/effectProfiles'

// 仅描述注册表结构，部件及停用标志等定义均取自内置模式，不能由预设提供。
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
    // Hanabi 为各效果缩放共享包络，首个效果静音时仍须保留后续效果所需的包络。
    if (source === 'beats') clockStrength = Math.max(clockStrength, strengths[id])
    for (const part of parts ?? []) {
      // 沿用 Folia 的 beatEffectPartId 格式，显式的零仍表示开启。
      strengths[id + ':' + part.key] = value?.parts?.[part.key] ?? 1
    }
  }
  return { strengths, clockStrength, active: Object.keys(strengths).length > 0 }
}
