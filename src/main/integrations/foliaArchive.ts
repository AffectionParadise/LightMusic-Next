import { Unzip, UnzipInflate, zipSync } from 'fflate'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { songPair, readablePair } from '../../core/foliaPair'
import type { FoliaAiTheme } from '../../shared/foliaAi'
import type { Theme } from '../../core/theme'
import type { Local, Prefs } from '../../shared/model'
import catalog from '../../shared/catalog.json'
import { effectProfile } from '../../shared/effectProfiles'

// Folia v0.8.4 src/services/sync/{syncTypes,syncArchive,syncFingerprint}.
// Import only color fields, never font paths, network resources or scripts.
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
  spectrum: color.optional()
})
const version = z.literal(1)
const row = z.object({
  fingerprint: z.string().min(1).max(600),
  theme: z.object({ light: palette, dark: palette }),
  updatedAt: z.string().datetime({ offset: true })
})
const bundle = z.object({
  kind: z.literal('folia-sync-export'),
  schemaVersion: version,
  settings: z
    .object({
      schemaVersion: version,
      data: z.object({
        visualizerMode: z.string().max(128).optional(),
        lyricsFontScale: z.number().optional(),
        visualizerOpacity: z.number().optional(),
        showSubtitleTranslation: z.boolean().optional()
      })
    })
    .nullable(),
  themes: z.array(z.unknown()).max(4000)
})
export type ThemeRecord = z.infer<typeof row>
const max = 4 * 1024 * 1024
export function foliaFingerprint(t: Local) {
  if (t.video || t.programId || t.remote?.programId) return
  if (t.source === 'NC') {
    const id = t.resourceId || String(t.remote?.id ?? t.id.replace(/^nc[-:]/i, ''))
    return /^\d{1,22}$/.test(id) ? 'netease:id:' + id : undefined
  }
  if (t.source || !t.title || !t.artist) return
  const clean = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
  const parts = [clean(t.title), clean(t.artists?.join(', ') || t.artist)]
  if (parts.some((v) => !v || /[|\\/\0]/.test(v))) return
  const fingerprint = ['local', ...parts, Math.round(t.duration / 5) * 5].join('|')
  if (fingerprint.length <= 600) return fingerprint
}
export function foliaRecord(fingerprint: string, theme: Theme) {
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
    accentColor: item.accent, secondaryColor: item.lyricHighlight, spectrum: item.spectrum
  })
  const result = {
    fingerprint,
    theme: theme.folia ? { light: site(theme.folia.light), dark: site(theme.folia.dark) } : { light: palette, dark: palette },
    updatedAt: new Date().toISOString(),
    source: 'manual'
  }
  row.parse(result)
  return result
}
export function paletteTheme(record: ThemeRecord, dark: boolean): Theme {
  const p = record.theme[dark ? 'dark' : 'light']
  const pair = songPair(record.theme)
  return {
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
}
export function exportFolia(p: Prefs, themes: ThemeRecord[]) {
  const at = new Date().toISOString()
  const file = (value: unknown) => Buffer.from(JSON.stringify(value))
  const entries: Record<string, Uint8Array> = {
    'meta.json': file({ kind: 'folia-sync-zip', schemaVersion: 1, exportedAt: at }),
    'themes/themes.json': file(themes)
  }
  if (p.style !== 'normal')
    entries['settings/current.json'] = file({
      schemaVersion: 1,
      updatedAt: at,
      data: {
        visualizerMode: p.style,
        showSubtitleTranslation: p.translation,
        lyricsFontScale: p.foliaProfiles[p.style]?.scale ?? 1,
        visualizerOpacity: p.foliaProfiles[p.style]?.opacity ?? 1
      }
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
  const mode = settings?.data.visualizerMode
  if (!mode || mode === 'normal' || !catalog.styles.some((s) => s.id === mode)) return {}
  const style = effectProfile(mode, {
    ...p.foliaProfiles[mode],
    ...(settings?.data.lyricsFontScale === undefined ? {} : { scale: settings.data.lyricsFontScale }),
    ...(settings?.data.visualizerOpacity === undefined ? {} : { opacity: settings.data.visualizerOpacity })
  })
  if (
    !style ||
    (settings?.data.lyricsFontScale !== undefined && style.scale === undefined) ||
    (settings?.data.visualizerOpacity !== undefined && style.opacity === undefined)
  )
    return {}
  return {
    style: mode,
    translation: settings?.data.showSubtitleTranslation ?? p.translation,
    foliaProfiles: { ...p.foliaProfiles, [mode]: style }
  }
}
export function mappedThemes(items: unknown[], tracks: Local[]) {
  const ids = new Map<string, Local | null>()
  for (const track of tracks) {
    const id = foliaFingerprint(track)
    if (id) ids.set(id, ids.has(id) ? null : track)
  }
  const rows = new Map<string, { track: Local; record: ThemeRecord }>()
  for (const item of items) {
    const parsed = row.safeParse(item)
    if (!parsed.success) continue
    const track = ids.get(parsed.data.fingerprint)
    if (!track) continue
    const previous = rows.get(track.id)
    if (previous && Date.parse(previous.record.updatedAt) >= Date.parse(parsed.data.updatedAt)) continue
    rows.set(track.id, { track, record: parsed.data })
  }
  return [...rows.values()]
}
