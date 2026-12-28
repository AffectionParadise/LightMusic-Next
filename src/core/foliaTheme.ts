import { brightness, mix } from '../shared/color'
import { readableSongTheme } from '../shared/foliaColors'
import type { Theme } from './theme'

function hex(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '#83b9ff'
}

function title(value: string) {
  const text = value.replace(/[\u0000-\u001f]/g, '').trim()
  return text.slice(0, 72) || 'LightMusic'
}

export function generateFoliaTheme(base: Theme, trackTitle: string, coverColor = '', mode?: 'LIGHT' | 'DARK'): Theme {
  const accent = hex(coverColor || base.colors.accent)
  const light = mode ? mode === 'LIGHT' : brightness(accent) > 0.48
  const background = light ? mix('#f5f7fb', accent, 0.16) : mix('#151a23', accent, 0.26)
  const ink = light ? '#151a23' : '#eff4fc'
  let highlight = light ? mix(accent, ink, 0.18) : mix(accent, '#ffffff', 0.2)
  if (!readableSongTheme({ background, textPrimary: ink, lyricHighlight: highlight })) highlight = mix(highlight, ink, 0.6)
  return {
    ...base,
    folia: undefined,
    id: 'folia-ai-preview',
    zh: title(trackTitle) + ' · Folia',
    en: title(trackTitle) + ' · Folia',
    mode: light ? 'LIGHT' : 'DARK',
    background,
    image: '',
    colors: {
      ...base.colors,
      textPrimary: ink,
      accent,
      lyricHighlight: highlight,
      spectrum: accent
    },
    category: 'custom'
  }
}
