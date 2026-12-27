// Only explicit face names can travel between machines. Host file handles,
// paths, CSS and URLs cannot be turned into a family or a fallback.
export const foliaFontCodes = {
  lfs: 'lyricsFontStyle', lfw: 'lyricsFontWeight', lcf: 'lyricsCustomFontFamily', lff: 'lyricsFontFallbackFamilies',
  sfi: 'subtitleFontInheritsLyrics', sfs: 'subtitleFontStyle', sfw: 'subtitleFontWeight',
  sff: 'subtitleFontFamily', sfff: 'subtitleFontFallbackFamilies'
} as const
export type FoliaFonts = Partial<{
  lyricsFontStyle: string
  lyricsFontWeight: number
  lyricsCustomFontFamily: string
  lyricsFontFallbackFamilies: string[]
  subtitleFontInheritsLyrics: boolean
  subtitleFontStyle: string
  subtitleFontWeight: number
  subtitleFontFamily: string
  subtitleFontFallbackFamilies: string[]
}>
export const fontFields = Object.values(foliaFontCodes)
export const faceName = (v: unknown): v is string => typeof v === 'string' &&
  /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} _-]{0,79}$/u.test(v) && v === v.trim()
function valid(key: keyof FoliaFonts, v: unknown) {
  switch (key) {
    case 'subtitleFontInheritsLyrics': return typeof v === 'boolean'
    case 'lyricsFontStyle':
    case 'subtitleFontStyle': return v === 'sans' || v === 'serif' || v === 'mono'
    case 'subtitleFontWeight':
    case 'lyricsFontWeight':
      return typeof v === 'number' && v>=100 && v<=900 && v%10===0
    case 'subtitleFontFamily':
    case 'lyricsCustomFontFamily': return faceName(v)
    default: return Array.isArray(v) && v.length<=8 && v.every(faceName) && new Set(v).size===v.length
  }
}

export function readFoliaFonts(data: Record<string, unknown>): FoliaFonts {
  const result: FoliaFonts = {}
  for (const field of fontFields) {
    const value = data[field]
    if (Object.hasOwn(data,field) && valid(field,value))
      Object.assign(result,{[field]:Array.isArray(value)?[...value]:value})
  }
  return result
}
export function validFoliaFonts(value: unknown): value is FoliaFonts {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const data = value as Record<string, unknown>
  return Object.keys(readFoliaFonts(data)).length===Object.keys(data).length
}

function override(style?: string, weight?: number, family?: string, fallback?: string[]) {
  const stack = [...new Set([...(family ? [family] : []), ...fallback ?? []])]
  return {
    ...(style && { fontStyle: style }),
    ...(weight && { fontWeight: weight }),
    ...(stack.length && { fontFamilyStack: stack, fontFamily: stack[0] })
  }
}
export function fontThemes(fonts: FoliaFonts = {}) {
  const f = fonts
  return {
    primary: override(f.lyricsFontStyle,f.lyricsFontWeight,f.lyricsCustomFontFamily,f.lyricsFontFallbackFamilies),
    secondary: f.subtitleFontInheritsLyrics === false ?
      override(f.subtitleFontStyle ?? 'sans',f.subtitleFontWeight ?? 500,f.subtitleFontFamily,f.subtitleFontFallbackFamilies) :
      undefined
  }
}
