import type { Line } from './lyricLine'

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

// 副行缺失时禁止沿用上一行翻译。
type MiniRowSettings = typeof miniDisplayDefaults & { translation?: boolean; romaji?: boolean }

export function miniRows(lines: Line[], index: number, prefs: MiniRowSettings) {
  const rows: MiniRow[] = []
  function addPair(line: Line | undefined, main: string, extra: string, next: boolean) {
    if (!line) return
    if (!line.roman && line.providedRoman) line = { ...line, roman: line.providedRoman }
    const original = line.text.trim()
    const source = miniRowSources.find(key => key === main && line[key]?.trim() && line[key]?.trim() !== original) ?? 'text'
    const text = line[source]?.trim()
    if (!text) return
    rows.push({ source, text, line, next, extra: false })
    const second = miniRowSources.find(key => {
      const candidate = line[key]?.trim()
      if (!candidate || candidate === text || (key !== 'text' && candidate === original)) return false
      return extra === 'auto'
        ? (key === 'sub' && prefs.translation) || (key === 'roman' && prefs.romaji)
        : key === extra
    })
    if (second) rows.push({ source: second, text: line[second]!.trim(), line, next, extra: true })
    else if (extra === 'auto' && !prefs.miniNext && lines[index + 1]?.text.trim()) {
      const upcoming = lines[index + 1]
      rows.push({ source: 'text', text: upcoming.text.trim(), line: upcoming, next: true, extra: true })
    }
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
      return value === 'off' || value === 'auto' || miniRowSources.some(s => s === value)
    case 'miniCurrentRow':
    case 'miniNextRow':
      return miniRowSources.some(s => s === value)
    case 'playerMaterial':
      return value === 'follow' || value === 'transparent' || value === 'acrylic'
    case 'scratchHandle':
      return value === 'off' || value === 'slim' || value === 'dot' || value === 'shapes' || value === 'badge'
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

// 为兼容 Java 导入及旧配置，着色值仍按千分比保存。滑块表示原生材质透出的程度。
export const maxGlassTint = 1000

export function materialTransparency(tint: number) {
  return (maxGlassTint - tint) / 10
}

export function materialTint(transparency: number) {
  return maxGlassTint - Math.round(transparency * 10)
}

export function materialOverlay(tint: number) {
  // 完全透明时保留一级不透明度，确保窗口命中检测有效。
  return Math.max(100 / 255, tint / 10) + '%'
}

export function playbackSurface(
  setting: string,
  shown: boolean,
  platform: string,
  build: number,
  alphaWindow: boolean,
  mainMaterial = 'none'
): { override?: 'transparent' | 'acrylic'; status?: 'restart' | 'unavailable' } {
  if (setting === 'follow') {
    return platform === 'win32' && alphaWindow && build >= 22621 && mainMaterial !== 'none'
      ? { status: 'restart' } : {}
  }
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

// 透明主窗和迷你窗的圆角和客户区统一换算为 CSS 像素。无法读取原生尺寸时只裁圆角。
export type WindowCornerClip = { radius: number; width: number; height: number; limit: number }

export const miniPanels = ['queue', 'playback', 'window', 'lyrics', 'tools'] as const
export type MiniPanel = (typeof miniPanels)[number]

export type DeskAction =
  | { type: 'ink'; x: number; width: number }
  | { type: 'idle' | 'tools' | 'options' | 'end' }
  | { type: 'move' | 'left' | 'right' | 'drag'; x: number; y: number; horizontal?: boolean }

export type MiniLayout = { panel: MiniPanel | null; above: boolean; panelHeight: number; nativeCorners: boolean }
