import type { Line } from '../core/lyrics'

export const miniDisplayDefaults = {
  miniClickThrough: false,
  miniSkipTaskbar: false,
  miniNext: false,
  miniCurrentRow: 'text',
  miniCurrentExtra: 'off',
  miniNextRow: 'text',
  miniNextExtra: 'off',
  miniTextShade: false,
  miniExpandCover: false
}

export const miniRowSources = ['text', 'sub', 'roman'] as const
export type MiniSource = (typeof miniRowSources)[number]
export type MiniRow = { source: MiniSource; text: string; line: Line; next: boolean; extra: boolean }

// Never reuse the previous line's translation for a missing secondary row.
export function miniRows(lines: Line[], index: number, prefs: typeof miniDisplayDefaults) {
  const rows: MiniRow[] = []
  function addPair(line: Line | undefined, main: string, extra: string, next: boolean) {
    if (!line) return
    if (!line.roman && line.providedRoman) line = { ...line, roman: line.providedRoman }
    const source = miniRowSources.find(key => key === main && line[key]?.trim()) ?? 'text'
    if (line[source]?.trim()) rows.push({ source, text: line[source]!, line, next, extra: false })
    const second = miniRowSources.find(key => key === extra && key !== source && line[key]?.trim())
    if (second) rows.push({ source: second, text: line[second]!, line, next, extra: true })
  }
  if (index < 0) return rows
  addPair(lines[index], prefs.miniCurrentRow, prefs.miniCurrentExtra, false)
  if (prefs.miniNext) addPair(lines[index + 1], prefs.miniNextRow, prefs.miniNextExtra, true)
  return rows
}

export function windowOptionValid(key: string, value: unknown) {
  switch (key) {
    case 'miniCurrentExtra':
    case 'miniNextExtra':
      return value === 'off' || miniRowSources.some(s => s === value)
    case 'miniCurrentRow':
    case 'miniNextRow':
      return miniRowSources.some(s => s === value)
    case 'playerMaterial':
      return value === 'follow' || value === 'transparent' || value === 'acrylic'
    case 'scratchHandle':
      return value === 'off' || value === 'slim' || value === 'badge'
    default:
      return true
  }
}

export function miniInteraction(prefs: typeof miniDisplayDefaults, tray: boolean, mac: boolean) {
  return { locked: tray && prefs.miniClickThrough, skip: tray && !mac && prefs.miniSkipTaskbar }
}

export function interfaceLanguage(languages: readonly string[]) {
  for (const tag of languages) {
    const base = tag.toLowerCase().split(/[-_]/, 1)[0]
    if (base === 'zh' || base === 'en') return base
  }
  return 'en'
}

export function playbackSurface(
  setting: string,
  shown: boolean,
  platform: string,
  build: number,
  alphaWindow: boolean
): { override?: 'transparent' | 'acrylic'; status?: 'restart' | 'unavailable' } {
  if (setting === 'follow') return {}
  if (platform !== 'darwin' && platform !== 'win32') return { status: 'unavailable' }
  if (setting === 'transparent') {
    if (!alphaWindow) return { status: 'restart' }
    return shown ? { override: 'transparent' } : {}
  }
  if (platform === 'win32') {
    if (!(build >= 22621)) return { status: 'unavailable' }
    if (alphaWindow) return { status: 'restart' }
  }
  return shown ? { override: 'acrylic' } : {}
}
