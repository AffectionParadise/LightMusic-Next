import catalog from './catalog.json'
import { tuneCharacters, tuneScenes } from './tune'

export type EffectProfile = {
  opacity?: number
  scale?: number
  tuning?: Record<string, unknown>
  params?: Record<string, unknown>
  section?: Record<string, unknown>
}
export type EffectProfiles = Record<string, EffectProfile>

export const nativeLyrics = (id: string) => id === 'normal' || id === 'lyricify'
const modes = new Set(catalog.styles.filter((s) => !nativeLyrics(s.id)).map((s) => s.id))
function safe(value: unknown, depth = 0): boolean {
  if (depth > 6) return false
  if (value === null || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) <= 1e7
  if (typeof value === 'string')
    return value.length <= 1024 && !/^(?:javascript|file|https?|data):/i.test(value)
  if (typeof value !== 'object') return false
  if (Array.isArray(value)) return value.length <= 128 && value.every((v) => safe(v, depth + 1))
  return Object.entries(value).every(
    ([k, v]) =>
      !['__proto__', 'constructor', 'prototype', 'apiKey', 'baseUrl', 'secret', 'password'].includes(k) &&
      k.length <= 100 &&
      safe(v, depth + 1)
  )
}

// Only small, per-mode data crosses the frame boundary. The stage applies the
// individual renderers' own schemas a second time when rebuilding their settings.
export function effectProfile(id: string, raw: unknown): EffectProfile | undefined {
  if (!modes.has(id) || !raw || typeof raw !== 'object' || Array.isArray(raw) || !safe(raw)) return
  if (JSON.stringify(raw).length > 32768) return
  const p = raw as EffectProfile
  const out: EffectProfile = {}
  if (typeof p.opacity === 'number' && p.opacity >= 0.1 && p.opacity <= 1) out.opacity = p.opacity
  if (typeof p.scale === 'number' && p.scale >= 0.5 && p.scale <= 2) out.scale = p.scale
  for (const key of ['tuning', 'params', 'section'] as const) {
    const obj = p[key]
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) out[key] = obj
  }
  return out
}
export function effectProfiles(data: unknown): EffectProfiles {
  const out: EffectProfiles = {}
  if (data && typeof data === 'object')
    for (const [id, value] of Object.entries(data)) {
      const p = effectProfile(id, value)
      if (p) out[id] = p
    }
  return out
}
export function tunePatch(p: EffectProfile) {
  const { character, scene, keywordColors } = p.tuning || {}
  return {
    ...(typeof character === 'string' && Object.hasOwn(tuneCharacters, character)
      ? { tuneCharacter: character }
      : {}),
    ...(typeof scene === 'string' && Object.hasOwn(tuneScenes, scene) ? { tuneScene: scene } : {}),
    ...(typeof keywordColors === 'boolean' ? { tuneKeywordColors: keywordColors } : {})
  }
}
