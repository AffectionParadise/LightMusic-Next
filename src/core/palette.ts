import { brightness, mix } from '../shared/color'
import { withSongColors } from './foliaPair'
import type { Theme } from './theme'
import type { Prefs } from '../shared/model'

export { brightness }

type Settings = Pick<Prefs, 'appearanceMode' | 'followOS' | 'coverAccent' | 'blendCover'>
export function resolvePalette(
  theme: Theme,
  p: Settings,
  dark: boolean,
  cover = '',
  automatic?: boolean
): Theme {
  const album = p.coverAccent && cover && !p.blendCover
  const mode = p.followOS
    ? dark
      ? 'DARK'
      : 'LIGHT'
    : p.appearanceMode === 'theme'
      ? theme.mode
      : p.appearanceMode.toUpperCase()
  const light =
    mode === 'AUTO' ? (automatic ?? brightness(album ? cover : theme.background) > 0.39) : mode === 'LIGHT'
  const chosen = light ? 'LIGHT' : 'DARK'
  if (theme.folia) theme = withSongColors(theme, light ? theme.folia.light : theme.folia.dark)
  if (theme.mode === chosen && !(p.coverAccent && cover)) return theme
  const base = light ? '#f5f7fb' : '#151a23'
  const ink = light ? '#151a23' : '#eff4fc'
  const change = theme.mode !== chosen
  const background = album
    ? mix(base, cover, 0.24)
    : change
      ? mix(base, theme.background, 0.12)
      : theme.background
  const accent =
    p.coverAccent && cover
      ? mix(p.blendCover ? mix(theme.colors.accent, cover, 0.55) : cover, ink, 0.25)
      : change
        ? mix(theme.colors.accent, ink, 0.44)
        : theme.colors.accent
  return {
    ...theme,
    mode: chosen,
    background,
    colors: {
      ...theme.colors,
      accent,
      textPrimary: change ? ink : theme.colors.textPrimary,
      lyricHighlight: change ? accent : theme.colors.lyricHighlight
    }
  }
}
