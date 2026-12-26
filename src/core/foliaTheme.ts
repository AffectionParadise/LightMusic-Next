import { readableSongTheme } from './foliaAiInput'
import type { Theme } from './theme'

function hex(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '#83b9ff'
}

function channels(value: string) {
  const color = hex(value)
  return [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16))
}

function color(values: number[]) {
  return '#' + values.map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('')
}

function mix(a: string, b: string, weight: number) {
  const first = channels(a)
  const second = channels(b)
  return color(first.map((value, index) => value + (second[index] - value) * weight))
}

function luminance(value: string) {
  const c = channels(value).map((channel) => channel / 255)
  const linear = c.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
}

function title(value: string) {
  const text = value.replace(/[\u0000-\u001f]/g, '').trim()
  return text.slice(0, 72) || 'LightMusic'
}

export function generateFoliaTheme(base: Theme, trackTitle: string, coverColor = '', mode?: 'LIGHT' | 'DARK'): Theme {
  const accent = hex(coverColor || base.colors.accent)
  const light = mode ? mode === 'LIGHT' : luminance(accent) > 0.48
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
