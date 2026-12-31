import catalog from './catalog.json'
import { tuneCharacters, tuneScenes } from './tune'

export type BeatSettings = Record<string, { on: boolean; strength: number; parts?: Record<string, number> }>

export type EffectProfile = {
  opacity?: number
  scale?: number
  tuning?: Record<string, unknown>
  params?: Record<string, unknown>
  section?: Record<string, unknown>
  beatEffects?: BeatSettings
}
export type EffectProfiles = Record<string, EffectProfile>

const modes = new Set(catalog.styles.filter((s) => s.id !== 'normal').map((s) => s.id))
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

// 导入仅保留当前样式的键，渲染进程还会与当前注册表中未停用的条目取交集。
function beatSettings(mode: string, raw: unknown): BeatSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
  const strength = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(2, value)) : 1
  const entries: BeatSettings = {}
  for (const [id, setting] of Object.entries(raw)) {
    if (!id.startsWith(mode + '.') || !/^[\w-]{1,32}\.[\w-]{1,32}$/.test(id) ||
        !setting || typeof setting !== 'object' || Array.isArray(setting)) continue
    const { on, parts, strength: amount } = setting
    const values = parts && typeof parts === 'object' && !Array.isArray(parts)
      ? Object.entries(parts).filter(([key]) => /^[\w-]{1,32}$/.test(key)).slice(0, 8)
      : []
    entries[id] = {
      on: on !== false,
      strength: strength(amount),
      ...(values.length && { parts: Object.fromEntries(values.map(([key, value]) => [key, strength(value)])) })
    }
    if (Object.keys(entries).length === 16) break
  }
  return Object.keys(entries).length ? entries : undefined
}

// 跨框架仅传各模式的少量数据，舞台重建设置时再按各渲染器自身结构校验。
export function effectProfile(id: string, raw: unknown, intent: 'read' | 'write' = 'read'): EffectProfile | undefined {
  if (!modes.has(id) || !raw || typeof raw !== 'object' || Array.isArray(raw) || !safe(raw)) return
  if (JSON.stringify(raw).length > 32768) return
  const p = raw as EffectProfile
  const out: EffectProfile = {}
  if (typeof p.opacity === 'number' && p.opacity >= 0.1 && p.opacity <= 1) out.opacity = p.opacity
  if (typeof p.scale === 'number' && p.scale >= 0.5 && p.scale <= 2) out.scale = p.scale
  const effects = beatSettings(id, p.beatEffects)
  if (effects) out.beatEffects = effects
  for (const key of ['tuning', 'params', 'section'] as const) {
    const obj = p[key]
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) out[key] = obj
  }
  // 单个样式仅用显式空对象重置。非空草稿若全部字段被过滤，不能在保存时误删原有调节。
  if (intent === 'write' && !Object.keys(out).length && Object.keys(raw).length) return
  return out
}
export function effectProfiles(data: unknown): EffectProfiles {
  const out: EffectProfiles = {}
  if (data && typeof data === 'object')
    for (const [id, value] of Object.entries(data)) {
      const p = effectProfile(id, value)
      // 整表中没有配置项的样式不算有效输入，防止损坏的表覆盖已有配置。
      if (p && Object.keys(p).length) out[id] = p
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
