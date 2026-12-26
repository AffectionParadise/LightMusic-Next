import { withSongColors } from './foliaPair'
import type { Theme } from './theme'
import type { Prefs } from '../shared/model'

export function brightness(color: string) {
  const channels = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

function mix(a: string, b: string, weight: number) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) => {
        const first = parseInt(a.slice(i, i + 2), 16)
        const last = parseInt(b.slice(i, i + 2), 16)
        return Math.round(first + (last - first) * weight)
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}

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
