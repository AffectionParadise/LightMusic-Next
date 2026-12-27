import { Unzip, UnzipInflate, zipSync } from 'fflate'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { songPair, readablePair } from '../../core/foliaPair'
import type { FoliaAiTheme } from '../../shared/foliaAi'
import type { Theme } from '../../core/theme'
import type { Local, Prefs } from '../../shared/model'
import catalog from '../../shared/catalog.json'
import { effectProfile } from '../../shared/effectProfiles'
import { fontFields, readFoliaFonts } from '../../shared/foliaFonts'
import { stageBackgrounds, stageModes, validFoliaDisplay, validStageRows, visualValue } from '../../shared/foliaPresentation'

// Folia v0.8.6 src/services/sync/{syncTypes,syncArchive,syncFingerprint}.
// Never import font paths, network resources or scripts.
const color = z
  .string()
  .trim()
  .regex(/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i)
  .transform((v) => (v.length === 4 ? '#' + [...v.slice(1)].map((c) => c + c).join('') : v))
const palette = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[^\p{Cc}]+$/u),
  backgroundColor: color,
  primaryColor: color,
  accentColor: color,
  secondaryColor: color,
  spectrum: color.optional(),
  fontStyle: z.enum(['sans', 'serif', 'mono']).optional().catch(undefined),
  animationIntensity: z.enum(['calm', 'normal', 'chaotic']).optional().catch(undefined),
  lyricsIcons: z.array(z.string().max(32)).max(16).optional().catch(undefined),
  wordColors: z.array(z.object({ word: z.string().max(24), color })).max(32).optional().catch(undefined)
})
const version = z.literal(1)
export const themeRow = z.object({
  fingerprint: z.string().min(1).max(600).regex(/^[^\p{Cc}]+$/u),
  source: z.enum(['manual', 'auto', 'fallback', 'edited']).catch('manual'),
  theme: z.object({ light: palette, dark: palette }),
  updatedAt: z.string().datetime({ offset: true })
})
export const visualSettings = z.object({
  ...Object.fromEntries(fontFields.map(key => [key, z.unknown().optional()])),
  subtitleFontScale: z.number().min(0.5).max(2).optional().catch(undefined),
  subtitleOverlayOpacity: z.number().min(0).max(1).optional().catch(undefined),
  aiThemeWordColorsEnabled: z.boolean().optional().catch(undefined),
  aiThemeLyricsIconsEnabled: z.boolean().optional().catch(undefined),
  useCoverColorBg: z.boolean().optional().catch(undefined),
  disableVisualizerGeometricBackground: z.boolean().optional().catch(undefined),
  disableVisualizerVignette: z.boolean().optional().catch(undefined),
  visualizerMode: z.string().max(128).optional(),
  lyricsFontScale: z.number().optional(),
  visualizerOpacity: z.number().optional(),
  showSubtitleTranslation: z.boolean().optional(),
  randomVisualizerModePerSong: z.boolean().optional(),
  randomVisualizerModes: z.array(z.string().max(128)).max(256).optional(),
  visualizerBackgroundMode: z.string().max(64).nullable().optional(),
  monetBackgroundTuning: z.unknown().optional(),
  nomandBackgroundTuning: z.unknown().optional(),
  latentBackgroundTuning: z.unknown().optional(),
  soraBackgroundTuning: z.unknown().optional(),
  backgroundOpacity: z.number().min(0).max(1).optional(),
  hidePlayerTranslationSubtitle: z.boolean().optional(),
  subtitleContentMode: z.string().max(48).optional(),
  subtitleOverlayLayout: z.string().max(56).optional(),
  subtitleOverlayBackground: z.boolean().optional(),
  subtitleUpcomingLyricsBlur: z.boolean().optional(),
  showHarmonySubtitle: z.boolean().optional(),
  harmonySubtitleBackground: z.boolean().optional(),
  smartBeat: z.object({ effects: z.record(z.string(), z.unknown()).optional() }).optional()
})
const bundle = z.object({
  kind: z.literal('folia-sync-export'),
  schemaVersion: version,
  settings: z
    .object({
      schemaVersion: version,
      data: visualSettings
    })
    .nullish(),
  themes: z.array(z.unknown()).max(4000)
})
export type ThemeRecord = z.infer<typeof themeRow>
export function publicThemeRecord(row: ThemeRecord): ThemeRecord {
  const clean = (p: ThemeRecord['theme']['light']) => {
    const result = { ...p }
    delete result.wordColors
    delete result.lyricsIcons
    return result
  }
  return { ...row, theme: { light: clean(row.theme.light), dark: clean(row.theme.dark) } }
}
const max = 4 * 1024 * 1024
const providers = new Map(Object.entries({
  NC: 'netease', QQ: 'qq', KG: 'kugou', KW: 'kuwo', MG: 'migu', QI: 'qianqian', QS: 'qishui', FS: '5sing'
}))
const online = new Set(providers.values())
online.add('qqmusic')
export function restorableFingerprint(value: string) {
  const exact = /^([a-z0-9]+):id:([\w.-]{1,128})$/.exec(value)
  if (exact) return online.has(exact[1])
  const fields = value.split('|')
  return fields.length === 4 && (online.has(fields[0]) || ['local', 'navidrome'].includes(fields[0])) &&
    fields.slice(1, 3).every(field => !!field.trim() && !/[:\\/\p{Cc}]/u.test(field)) && /^\d{1,8}$/.test(fields[3])
}
export function foliaFingerprints(t: Local): string[] {
  if (t.video || t.programId || t.remote?.programId) return []
  const provider = t.source ? providers.get(t.source) : t.remote?.navidrome ? 'navidrome' : 'local'
  if (!provider) return []
  const ids = new Set<string>()
  if (t.source) {
    const candidates = [t.resourceId, t.remote?.id]
    if (t.source === 'NC' && /^nc[-:]/i.test(t.id)) candidates.push(t.id.slice(3))
    if (t.source === 'QQ') candidates.push(t.remote?.mid, t.remote?.songId)
    if (t.source === 'KG') candidates.push(t.remote?.hash)
    for (const item of candidates) {
      if (typeof item !== 'string' && !(typeof item === 'number' && Number.isSafeInteger(item))) continue
      const id = String(item).trim()
      if (t.source === 'NC' ? /^\d{1,22}$/.test(id) : /^[\w.-]{1,128}$/.test(id)) {
        ids.add(provider + ':id:' + id)
      }
    }
  }
  const clean = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
  const parts = [clean(t.title || ''), clean(t.artists?.filter(Boolean).join(', ') || t.artist || '')]
  if (Number.isFinite(t.duration) && t.duration >= 0 && parts.some(Boolean) && !parts.some(v => /[|:\\/\p{Cc}]/u.test(v))) {
    const fingerprint = [provider, parts[0] || 'unknown-title', parts[1] || 'unknown-artist', Math.round(t.duration / 5) * 5].join('|')
    if (fingerprint.length <= 600 && restorableFingerprint(fingerprint)) ids.add(fingerprint)
  }
  return [...ids]
}
export function foliaFingerprint(t: Local) {
  return foliaFingerprints(t)[0]
}
type TrackedTheme = Theme & {
  foliaOrigin?: { source: ThemeRecord['source']; updatedAt: string; signature: string; decoration?: string }
}
function publicPalette(theme: Theme) {
  const palette = {
    name: theme.zh || theme.en,
    backgroundColor: theme.background.slice(0, 7),
    primaryColor: theme.colors.textPrimary.slice(0, 7),
    accentColor: theme.colors.accent.slice(0, 7),
    secondaryColor: (theme.colors.lyricHighlight || theme.colors.accent).slice(0, 7),
    fontStyle: 'sans',
    animationIntensity: 'normal'
  }
  // Cloud transport deliberately omits lyric fragments and decorations.
  const site = (item: FoliaAiTheme) => ({
    ...palette, name: item.name, backgroundColor: item.background, primaryColor: item.textPrimary,
    accentColor: item.accent, secondaryColor: item.lyricHighlight, spectrum: item.spectrum,
    fontStyle: item.fontStyle ?? 'sans', animationIntensity: item.animationIntensity ?? 'normal'
  })
  return theme.folia ? { light: site(theme.folia.light), dark: site(theme.folia.dark) } : { light: palette, dark: palette }
}
const signature = (palette: ReturnType<typeof publicPalette>) =>
  createHash('sha256').update(JSON.stringify(palette)).digest('hex')
function ornaments(theme: Theme) {
  const pair = songPair(theme.folia)
  if (!pair || !readablePair(pair)) return
  const fields = (p: FoliaAiTheme) => ({
    ...(p.wordColors?.length && { wordColors: p.wordColors }),
    ...(p.lyricsIcons?.length && { lyricsIcons: p.lyricsIcons })
  })
  return { light: fields(pair.light), dark: fields(pair.dark) }
}
function ornamentRevision(theme: Theme) {
  return createHash('sha256').update(JSON.stringify(ornaments(theme) ?? {})).digest('hex')
}
export function foliaRecord(fingerprint: string, theme: TrackedTheme, localPreview = false) {
  const colors = publicPalette(theme)
  const origin = theme.foliaOrigin
  const same = origin && origin.signature === signature(colors) &&
    (!localPreview || !origin.decoration || origin.decoration === ornamentRevision(theme))
  const decorations = localPreview && ornaments(theme)
  const result = {
    fingerprint,
    theme: decorations ? {
      light: { ...colors.light, ...decorations.light }, dark: { ...colors.dark, ...decorations.dark }
    } : colors,
    updatedAt: same ? origin.updatedAt : new Date().toISOString(),
    source: same ? origin.source : origin ? 'edited' as const : 'manual' as const
  }
  return themeRow.parse(result)
}
export function paletteTheme(record: ThemeRecord, dark: boolean): TrackedTheme {
  const p = record.theme[dark ? 'dark' : 'light']
  const pair = songPair(record.theme)
  const result: TrackedTheme = {
    id: randomUUID(),
    ...(pair && readablePair(pair) && JSON.stringify(record.theme.light) !== JSON.stringify(record.theme.dark) && { folia: pair }),
    zh: p.name,
    en: p.name,
    image: '',
    background: p.backgroundColor,
    mode: dark ? 'DARK' : 'LIGHT',
    colors: {
      accent: p.accentColor,
      textPrimary: p.primaryColor,
      lyricHighlight: p.secondaryColor,
      spectrum: p.spectrum ?? p.accentColor
    }
  }
  result.foliaOrigin = {
    source: record.source, updatedAt: record.updatedAt, signature: signature(publicPalette(result)),
    decoration: ornamentRevision(result)
  }
  return result
}
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
// Background image sources are deliberately device-local. Restrict the
// transport to primitive tuning keys from Folia's four built-in backgrounds.
const backgroundKeys = {
  monet: [
    'backgroundLayout', 'backgroundBlurPx', 'backgroundOverlayOpacity', 'backgroundGrayscale', 'backgroundSaturation',
    'backgroundWash', 'backgroundHalfPaneOffsetX', 'backgroundWashColorMode', 'backgroundWashCustomColor',
    'backgroundDriftEnabled', 'backgroundDriftStrength', 'backgroundStreaksEnabled'
  ],
  nomand: [
    'effect', 'ditheringType', 'size', 'colorSteps', 'originalColors', 'inverted', 'flutedGlassSize',
    'flutedGlassDistortion', 'flutedGlassBlur', 'paperTextureContrast', 'paperTextureRoughness', 'paperTextureFiber',
    'halftoneDotsSize', 'halftoneDotsRadius', 'halftoneDotsContrast', 'halftoneDotsOriginalColors', 'halftoneDotsInverted',
    'lensDistortionSpread', 'lensDistortionBulge', 'lensDistortionDispersion', 'asciiScale', 'asciiMotion',
    'asciiOriginalColors', 'asciiInverted', 'overlayEnabled', 'overlayOpacity'
  ],
  latent: [
    'displayMode', 'colorSource', 'dynamicOnlyInPlayer', 'enhancedBeatResponse', 'ditheringSpeed', 'ditheringAudioSpeed',
    'ditheringSize', 'ditheringOpacity', 'meshSpeed', 'meshAudioSpeed', 'meshDistortion', 'meshSwirl', 'overlayEnabled', 'overlayOpacity'
  ],
  sora: ['blank']
}
function backgroundTunings(source: Record<string, unknown>, outgoing: boolean) {
  const result: Prefs['foliaDisplay']['backgrounds'] = {}
  for (const [mode, keys] of Object.entries(backgroundKeys)) {
    const name = mode + 'BackgroundTuning'
    const from = object(source[outgoing ? mode : name])
    const to = outgoing ? name : mode
    const values: Record<string, string | number | boolean> = {}
    for (const key of keys) {
      const value = from[key]
      if (visualValue(value)) values[key] = value
    }
    if (Object.keys(values).length) result[to] = values
  }
  return result
}
// Retain unrelated settings on the server. Never change its analysis mode,
// server URLs, host credentials, fonts or remote-only tuning parameters.
export function foliaVisualData(p: Prefs, existing: Record<string, unknown> = {}) {
  const d = p.foliaDisplay
  const profile = p.foliaProfiles[p.style]
  const backgrounds = Object.entries(backgroundTunings(d.backgrounds, true))
    .map(([key, tuning]) => [key, { ...object(existing[key]), ...tuning }])
  const retained = object(existing.smartBeat)
  const effects = { ...object(retained.effects) }
  for (const [id, setting] of Object.entries(profile?.beatEffects ?? {})) {
    const old = object(effects[id])
    effects[id] = { ...old, ...setting, ...(setting.parts && { parts: { ...object(old.parts), ...setting.parts } }) }
  }
  return {
    ...existing,
    ...Object.fromEntries(backgrounds),
    visualizerMode: p.style,
    ...readFoliaFonts(d.fonts ?? {}),
    subtitleFontScale: d.subtitleScale,
    subtitleOverlayOpacity: d.subtitleOpacity,
    aiThemeWordColorsEnabled: d.keywords,
    aiThemeLyricsIconsEnabled: d.icons,
    useCoverColorBg: d.coverColor,
    disableVisualizerGeometricBackground: !d.shapes,
    disableVisualizerVignette: !d.vignette,
    showSubtitleTranslation: p.translation,
    lyricsFontScale: profile?.scale ?? 1,
    visualizerOpacity: profile?.opacity ?? 1,
    randomVisualizerModePerSong: p.foliaRandom,
    randomVisualizerModes: d.pool,
    ...(d.background !== 'host' && { visualizerBackgroundMode: d.background }),
    backgroundOpacity: d.opacity,
    hidePlayerTranslationSubtitle: !d.subtitles,
    ...(d.content !== 'auto' && { subtitleContentMode: d.content }),
    ...(d.rows !== 'auto' && { subtitleOverlayLayout: d.rows + (d.upcoming ? '' : '|only') }),
    subtitleOverlayBackground: d.shade,
    subtitleUpcomingLyricsBlur: d.blur,
    showHarmonySubtitle: d.harmony,
    harmonySubtitleBackground: d.harmonyShade,
    ...(profile?.beatEffects && { smartBeat: { ...retained, effects } })
  }
}

export function exportFolia(p: Prefs, themes: ThemeRecord[], decorations = false) {
  if (themes.length > 4000) throw Error('size')
  const at = new Date().toISOString()
  const file = (value: unknown) => Buffer.from(JSON.stringify(value))
  const entries: Record<string, Uint8Array> = {
    'meta.json': file({ kind: 'folia-sync-zip', schemaVersion: 1, exportedAt: at }),
    'themes/themes.json': file(themes.map(row => decorations ? themeRow.parse(row) : publicThemeRecord(row)))
  }
  if (p.style !== 'normal')
    entries['settings/current.json'] = file({
      schemaVersion: 1,
      updatedAt: at,
      data: foliaVisualData(p)
    })
  if (Object.values(entries).reduce((n, b) => n + b.byteLength, 0) > max) throw Error('size')
  return zipSync(entries)
}
export function readFolia(bytes: Uint8Array) {
  if (bytes.length > max) throw Error('size')
  if (bytes[0] !== 80 || bytes[1] !== 75)
    return bundle.parse(JSON.parse(Buffer.from(bytes).toString('utf8')))
  const seen = new Set<string>(),
    entries = new Map<string, unknown>()
  let size = 0
  const zip = new Unzip((file) => {
    const key = file.name
    if (
      !['meta.json', 'themes/themes.json', 'settings/current.json'].includes(key) ||
      seen.has(key) ||
      (file.originalSize ?? 0) > max
    )
      throw Error('entry')
    seen.add(key)
    const chunks: Uint8Array[] = []
    file.ondata = (e, part, end) => {
      if (e) throw e
      size += part.length
      if (size > max) throw Error('size')
      chunks.push(part)
      if (end) entries.set(key, JSON.parse(Buffer.concat(chunks).toString('utf8')))
    }
    file.start()
  })
  zip.register(UnzipInflate)
  for (let i = 0; i < bytes.length; i += 4096)
    zip.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length)
  if (entries.size !== seen.size) throw Error('incomplete')
  z.object({ kind: z.literal('folia-sync-zip'), schemaVersion: version }).parse(entries.get('meta.json'))
  return bundle.parse({
    kind: 'folia-sync-export',
    schemaVersion: 1,
    settings: entries.get('settings/current.json') ?? null,
    themes: entries.get('themes/themes.json')
  })
}
export function foliaVisual(p: Prefs, settings: z.infer<typeof bundle>['settings']): Partial<Prefs> {
  if (!settings) return {}
  const d = settings.data, mode = d.visualizerMode
  if (!mode || mode === 'normal' || !catalog.styles.some((s) => s.id === mode)) return {}
  const style = effectProfile(mode, {
    ...p.foliaProfiles[mode],
    ...(d.smartBeat?.effects && {
      beatEffects: { ...p.foliaProfiles[mode]?.beatEffects, ...effectProfile(mode, { beatEffects: d.smartBeat.effects })?.beatEffects }
    }),
    ...(settings?.data.lyricsFontScale === undefined ? {} : { scale: settings.data.lyricsFontScale }),
    ...(settings?.data.visualizerOpacity === undefined ? {} : { opacity: settings.data.visualizerOpacity })
  })
  if (
    !style ||
    (settings?.data.lyricsFontScale !== undefined && style.scale === undefined) ||
    (settings?.data.visualizerOpacity !== undefined && style.opacity === undefined)
  )
    return {}
  const pool = d.randomVisualizerModes && [...new Set(d.randomVisualizerModes.filter(id => stageModes.includes(id)))]
  const rows = d.subtitleOverlayLayout?.replace(/\|only$/, '')
  const backgrounds = { ...p.foliaDisplay.backgrounds }
  for (const [key, overrides] of Object.entries(backgroundTunings(d, false)))
    backgrounds[key] = { ...backgrounds[key], ...overrides }
  const fonts = readFoliaFonts(d)
  const display = {
    ...p.foliaDisplay,
    ...(Object.keys(fonts).length && { fonts: { ...p.foliaDisplay.fonts, ...fonts } }),
    subtitleScale: d.subtitleFontScale ?? p.foliaDisplay.subtitleScale,
    subtitleOpacity: d.subtitleOverlayOpacity ?? p.foliaDisplay.subtitleOpacity,
    keywords: d.aiThemeWordColorsEnabled ?? p.foliaDisplay.keywords,
    icons: d.aiThemeLyricsIconsEnabled ?? p.foliaDisplay.icons,
    coverColor: d.useCoverColorBg ?? p.foliaDisplay.coverColor,
    shapes: d.disableVisualizerGeometricBackground === undefined ? p.foliaDisplay.shapes : !d.disableVisualizerGeometricBackground,
    vignette: d.disableVisualizerVignette === undefined ? p.foliaDisplay.vignette : !d.disableVisualizerVignette,
    backgrounds,
    ...(pool && (pool.length || !d.randomVisualizerModes?.length) && { pool }),
    ...(d.visualizerBackgroundMode && stageBackgrounds.includes(d.visualizerBackgroundMode) && { background: d.visualizerBackgroundMode }),
    ...(validStageRows(rows) && { rows, upcoming: !d.subtitleOverlayLayout?.endsWith('|only') }),
    ...((d.subtitleContentMode === 'translation' || d.subtitleContentMode === 'romanization') && { content: d.subtitleContentMode }),
    opacity: d.backgroundOpacity ?? p.foliaDisplay.opacity,
    subtitles: d.hidePlayerTranslationSubtitle === undefined ? p.foliaDisplay.subtitles : !d.hidePlayerTranslationSubtitle,
    shade: d.subtitleOverlayBackground ?? p.foliaDisplay.shade,
    blur: d.subtitleUpcomingLyricsBlur ?? p.foliaDisplay.blur,
    harmony: d.showHarmonySubtitle ?? p.foliaDisplay.harmony,
    harmonyShade: d.harmonySubtitleBackground ?? p.foliaDisplay.harmonyShade
  }
  return {
    style: mode,
    ...(validFoliaDisplay(display) && { foliaDisplay: display }),
    foliaRandom: d.randomVisualizerModePerSong ?? p.foliaRandom,
    translation: settings?.data.showSubtitleTranslation ?? p.translation,
    foliaProfiles: { ...p.foliaProfiles, [mode]: style }
  }
}
export function mappedThemes(items: unknown[], tracks: Local[]) {
  const ids = new Map<string, Local | null>()
  for (const track of tracks) {
    for (const id of foliaFingerprints(track)) ids.set(id, ids.has(id) ? null : track)
  }
  const rows = new Map<string, { track: Local; record: ThemeRecord }>()
  for (const item of items) {
    const parsed = themeRow.safeParse(item)
    if (!parsed.success) continue
    const track = ids.get(parsed.data.fingerprint.replace(/^qqmusic(?=:id:|\|)/, 'qq'))
    if (!track) continue
    const previous = rows.get(track.id)
    if (previous) {
      const exact = parsed.data.fingerprint.includes(':id:')
      const previousExact = previous.record.fingerprint.includes(':id:')
      if (previousExact !== exact ? previousExact :
          Date.parse(previous.record.updatedAt) >= Date.parse(parsed.data.updatedAt)) continue
    }
    rows.set(track.id, { track, record: parsed.data })
  }
  return [...rows.values()]
}
