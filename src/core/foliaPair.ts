import type { Theme } from './theme'
import type { FoliaAiTheme } from '../shared/foliaAi'

export function withSongColors(theme: Theme, item: FoliaAiTheme): Theme {
  const { name, mode, background, textPrimary, accent, lyricHighlight, spectrum } = item
  return { ...theme, zh: name, en: name, mode, background, colors: { textPrimary, accent, lyricHighlight, spectrum } }
}

export function fromTheme(theme: Theme, old?: FoliaAiTheme): FoliaAiTheme {
  return { ...old, name: theme.zh.trim().slice(0, 80) || 'Folia', mode: theme.mode === 'LIGHT' ? 'LIGHT' : 'DARK',
    background: theme.background, textPrimary: theme.colors.textPrimary, accent: theme.colors.accent,
    lyricHighlight: theme.colors.lyricHighlight || theme.colors.accent, spectrum: theme.colors.spectrum || theme.colors.accent }
}
