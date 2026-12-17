export const fonts = [
  {
    key: 'harmony',
    name: '鸿蒙',
    en: 'HarmonyOS',
    family: 'LM Harmony',
    file: 'HarmonyOS_Sans_SC_Medium.ttf'
  },
  { key: 'mi', name: '小米', en: 'MiSans', family: 'LM MiSans', file: 'MiSans-Demibold.ttf' },
  {
    key: 'sourcehan',
    name: '思源黑体',
    en: 'Source Han',
    family: 'LM Source Han',
    file: 'SourceHanSansCN-Medium.otf'
  },
  {
    key: 'pixel',
    name: '像素',
    en: 'Pixel',
    family: 'LM Pixel',
    file: 'fusion-pixel-12px-monospaced-zh_hans.ttf'
  }
] as const
export type FontItem = { key: string; name: string }
export function fontFamily(key: string) {
  if (/^local:[\p{L}\p{M}\p{N} ._&()+,'@!#™®·-]{1,180}$/u.test(key)) return key.slice(6).trim() || undefined
  if (/^file:[a-f0-9]{64}$/.test(key)) return 'LM File ' + key.slice(5)
  return fonts.find((font) => font.key === key)?.family
}
export function lyricFamily(p: { uiFont: string; lyricFont: string }) {
  return fontFamily(p.lyricFont === 'inherit' ? p.uiFont : p.lyricFont)
}
