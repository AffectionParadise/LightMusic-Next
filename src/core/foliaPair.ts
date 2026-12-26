import type { Theme } from './theme'
import { validFoliaAiTheme, type FoliaAiTheme, type FoliaPair } from '../shared/foliaAi'
import { readableSongTheme } from './foliaAiInput'

export const lyricIcons = ['Star', 'Heart', 'Moon', 'Sun', 'Music', 'Cloud', 'Snowflake', 'Flower', 'Leaf', 'Sparkles']

function record(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {}
}

export function songColors(value: unknown, lyrics?: string[], expected?: FoliaAiTheme['mode']): FoliaAiTheme | undefined {
  const item = record(value)
  const base = {
    name: item.name, mode: item.mode ?? expected,
    background: item.background ?? item.backgroundColor, textPrimary: item.textPrimary ?? item.primaryColor,
    accent: item.accent ?? item.accentColor, lyricHighlight: item.lyricHighlight ?? item.secondaryColor,
    spectrum: item.spectrum ?? item.accentColor ?? item.accent
  }
  if (!validFoliaAiTheme(base) || (expected && base.mode !== expected)) return
  const result: FoliaAiTheme = { ...base, name: base.name.trim() }
  if (item.fontStyle === 'sans' || item.fontStyle === 'serif' || item.fontStyle === 'mono') result.fontStyle = item.fontStyle
  if (item.animationIntensity === 'calm' || item.animationIntensity === 'normal' || item.animationIntensity === 'chaotic')
    result.animationIntensity = item.animationIntensity
  const words = new Map<string, string>()
  if (Array.isArray(item.wordColors)) {
    for (const entry of item.wordColors.slice(0, 32)) {
      const { word, color } = record(entry)
      if (typeof word === 'string' && word.trim() && word.length <= 24 && !/[\u0000-\u001f]/.test(word) &&
          (!lyrics || lyrics.some(line => line.includes(word))) &&
          typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color) &&
          readableSongTheme({ ...base, lyricHighlight: color })) words.set(word, color)
      if (words.size === 12) break
    }
  }
  if (words.size) result.wordColors = Array.from(words, ([word, color]) => ({ word, color }))
  if (Array.isArray(item.lyricsIcons)) {
    const icons = new Set<string>()
    for (const name of item.lyricsIcons.slice(0, 16)) {
      const icon = typeof name === 'string' && lyricIcons.find(x => x.toLowerCase() === name.toLowerCase())
      if (icon) icons.add(icon)
    }
    if (icons.size) result.lyricsIcons = [...icons].slice(0, 6)
  }
  return result
}

export function songPair(value: unknown, lyrics?: string[]): FoliaPair | undefined {
  const item = record(value)
  const light = songColors(item.light, lyrics, 'LIGHT')
  const dark = songColors(item.dark, lyrics, 'DARK')
  if (light && dark) return { light, dark }
}

export function readablePair(pair: FoliaPair) {
  return readableSongTheme(pair.light) && readableSongTheme(pair.dark)
}

export function withSongColors(theme: Theme, item: FoliaAiTheme): Theme {
  const { name, mode, background, textPrimary, accent, lyricHighlight, spectrum } = item
  return { ...theme, zh: name, en: name, mode, background, colors: { textPrimary, accent, lyricHighlight, spectrum } }
}

export function fromTheme(theme: Theme, old?: FoliaAiTheme): FoliaAiTheme {
  return { ...old, name: theme.zh.trim().slice(0, 80) || 'Folia', mode: theme.mode === 'LIGHT' ? 'LIGHT' : 'DARK',
    background: theme.background, textPrimary: theme.colors.textPrimary, accent: theme.colors.accent,
    lyricHighlight: theme.colors.lyricHighlight || theme.colors.accent, spectrum: theme.colors.spectrum || theme.colors.accent }
}
