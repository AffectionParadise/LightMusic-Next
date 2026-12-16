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
export function fontFamily(key: string) {
  return fonts.find((font) => font.key === key)?.family
}
export function lyricFamily(p: { uiFont: string; lyricFont: string }) {
  return fontFamily(p.lyricFont === 'inherit' ? p.uiFont : p.lyricFont)
}
