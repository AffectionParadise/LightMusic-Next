import { createHash } from 'node:crypto'
import catalog from '../shared/catalog.json'
import type { Theme } from './theme'
import { legacyEffects, sound, validCurve } from '../shared/effects'
import type { State } from '../shared/model'

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
function color(x: unknown) {
  if (typeof x === 'string' && /^#?[a-f0-9]{6}$/i.test(x)) return '#' + x.replace('#', '')
}
function unique(name: string, names: Set<string>, limit: number) {
  let next = name.slice(0, limit)
  for (let i = 1; names.has(next); i++) {
    const suffix = i === 1 ? ' (Java)' : ' (Java ' + i + ')'
    next = name.slice(0, limit - suffix.length) + suffix
  }
  names.add(next)
  return next
}
const roles = {
  text: 'textPrimary',
  selected: 'accent',
  fore: 'hover',
  lyric: 'lyric',
  highlight: 'lyricHighlight',
  timeBar: 'played',
  icon: 'icon',
  scrollBar: 'scroll',
  slider: 'slider',
  spectrum: 'spectrum'
}
function oldTheme(item: Record<string, unknown>, name: string): Theme {
  const colors: Theme['colors'] & Record<string, string> = { textPrimary: '#ffffff', accent: '#83b9ff' }
  for (const [key, role] of Object.entries(roles)) {
    const hex = color(item[key + 'Color'])
    if (hex) colors[role] = hex + (key === 'fore' ? '14' : '')
  }
  const [r, g, b] = [1, 3, 5].map((i) => {
    const x = parseInt(colors.textPrimary.slice(i, i + 2), 16) / 255
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18
  const background = color(item.bgColor) || (light ? '#f4f6fa' : '#151a23')
  // Never follow image paths or trust an imported theme ID as a local filename.
  const hash = createHash('sha256')
    .update(JSON.stringify(['java', name, colors, background]))
    .digest('hex')
  const id = [
    hash.slice(0, 8),
    hash.slice(8, 12),
    hash.slice(12, 16),
    hash.slice(16, 20),
    hash.slice(20, 32)
  ].join('-')
  return {
    id,
    zh: name,
    en: name,
    image: '',
    mode: light ? 'LIGHT' : 'DARK',
    background,
    colors,
    opacity: 0.42
  }
}
export function javaDesigns(raw: Record<string, unknown>) {
  const themes: { key: string; theme: Theme }[] = []
  const custom = Array.isArray(raw.customThemes) ? raw.customThemes : []
  for (const value of custom.slice(0, 256)) {
    const row = record(value)
    if (typeof row.name !== 'string' || !row.name.trim()) continue
    const theme = oldTheme(row, row.name.trim().slice(0, 100))
    themes.push({ key: typeof row.themeId === 'string' ? row.themeId : theme.id, theme })
  }
  const styles = record(raw.themeSettings)
  const byKey = (key: unknown) =>
    catalog.themes.find((t) => t.id === key)?.id || themes.find((x) => x.key === key)?.theme.id
  const mapped = (v: unknown) => (Array.isArray(v) ? v.map(byKey).filter((x): x is string => !!x) : [])
  const audio = record(raw.audioEffects),
    presets: State['presets'] = []
  for (const [name, eq] of Object.entries(record(audio.presets))) {
    const item = record(eq)
    if (
      !name.trim() ||
      (!validCurve('eq', item.gains) &&
        !(item.parametric === true && validCurve('peaks', item.parametricGains)))
    )
      continue
    const values = { ...sound }
    legacyEffects({ equalizer: item }, values)
    presets.push({ name: name.trim().slice(0, 40), values, eqOnly: true })
    if (presets.length === 60) break
  }
  const active =
    typeof audio.preset === 'string' && audio.preset.startsWith('user:') ? audio.preset.slice(5) : ''
  return {
    themes,
    presets,
    active,
    selected: byKey(raw.currentThemeId),
    stars: mapped(styles.favorites),
    recent: mapped(styles.recent)
  }
}
export function mergeJavaDesigns(s: State, source: ReturnType<typeof javaDesigns>) {
  const ids = new Set([...catalog.themes, ...s.themes].map((t) => t.id))
  const labels = new Set([...catalog.themes, ...s.themes].map((t) => t.zh))
  for (const { theme } of source.themes) {
    if (ids.has(theme.id)) continue
    const name = unique(theme.zh, labels, 100)
    s.themes.push({ ...theme, zh: name, en: name })
    ids.add(theme.id)
  }
  if (source.selected && ids.has(source.selected) && !s.themeArchive.includes(source.selected))
    s.prefs.theme = source.selected
  s.themeStars = [...new Set([...s.themeStars, ...source.stars])]
  s.themeRecent = [...new Set([...s.themeRecent, ...source.recent])].slice(0, 10)
  const names = new Set(s.presets.map((p) => p.name))
  for (const p of source.presets) {
    if (s.presets.length >= 60) break
    const exact = s.presets.find(
      (x) => x.eqOnly && x.legacyName === p.name && JSON.stringify(x.values) === JSON.stringify(p.values)
    )
    if (exact) continue
    s.presets.push({ ...p, legacyName: p.name, name: unique(p.name, names, 40) })
  }
}
