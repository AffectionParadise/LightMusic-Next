import catalog from './catalog.json'
import type { Line } from '../core/lyrics'
import type { Prefs } from './model'
import { validDirector, type StyleDirector } from './foliaDirector'
import { validFoliaFonts, type FoliaFonts } from './foliaFonts'
import { readablePair, songPair } from '../core/foliaPair'
import type { FoliaPair } from './foliaAi'

export const stageModes = catalog.styles.map(({ id }) => id).filter(id => id !== 'normal')
export const handwritingModes = ['nebbia', 'miro', 'classic', 'cadenza', 'partita', 'fume']
export const stageBackgrounds = ['host', 'common', 'latent', 'monet', 'nomand', 'sora']
export const stageRows = ['current', 'translation', 'romanization']
export const stageFollowers = ['next', 'translation', 'romanization']

// An empty pool follows the installed catalogue, including future bundled effects.
// A nonempty pool is an explicit selection and may contain just one effect.
const displayBase = {
  pool: [] as string[],
  backgrounds: {} as Record<string, Record<string, string | number | boolean>>,
  background: 'host',
  coverColor: false,
  opacity: 0.75,
  shapes: true,
  vignette: true,
  harmony: true,
  harmonyShade: true,
  subtitles: true,
  content: 'auto',
  rows: 'auto',
  upcoming: false,
  blur: true,
  shade: true,
  subtitleOpacity: 1,
  subtitleScale: 1,
  keywords: true,
  icons: true
}

export const cinemaDefaults = {
  enabled: false, houseLights: false, curtainsOnPause: true, spatial: false,
  seat:'middle' as 'front' | 'middle' | 'back',
  quality:'low' as 'low' | 'medium' | 'high'
}
export type CinemaOptions = typeof cinemaDefaults
function validCinema(c?: CinemaOptions) {
  return c && typeof c === 'object' && !Array.isArray(c) &&
    Object.keys(c).length === Object.keys(cinemaDefaults).length &&
    Object.entries(cinemaDefaults).every(([key,v]) => Object.hasOwn(c,key) && typeof c[key as keyof CinemaOptions] === typeof v) &&
    ['front','middle','back'].includes(c.seat) && ['low','medium','high'].includes(c.quality)
}
export type FoliaSampling = {
  ssaa: boolean
  msaa: boolean
  smooth?: boolean
  pauseExport?: boolean
  autoReload?: boolean
  revision?: number
}
export const samplingDefaults = { ssaa: false, msaa: false, smooth: true, pauseExport: true, autoReload: true }
export function reapplySampling(display: FoliaDisplay) {
  const value: FoliaSampling = display.sampling ?? samplingDefaults
  return { foliaDisplay: { ...display, sampling: { ...value, revision: ((value.revision ?? 0) + 1) % 65536 } } }
}
function validSampling(value?: FoliaSampling) {
  return !!value && typeof value.ssaa === 'boolean' && typeof value.msaa === 'boolean' &&
    Object.entries(value).every(([key, v]) => key === 'revision'
      ? typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 65536 : Object.hasOwn(samplingDefaults, key) && typeof v === 'boolean')
}
export type FoliaDisplay = typeof displayBase & {
  fonts?: FoliaFonts
  pair?: FoliaPair
  headerBlur?: boolean
  cinema?: CinemaOptions
  director?: StyleDirector
  sampling?: FoliaSampling
}
export const foliaDisplayDefaults: FoliaDisplay = displayBase
export function visualValue(value: unknown): value is string | boolean | number {
  return typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 100000) ||
    (typeof value === 'string' && /^(?:#[\da-f]{3,8}|[a-zA-Z0-9_-]{1,64})$/i.test(value))
}
function validBackgrounds(values: FoliaDisplay['backgrounds']) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return false
  return Object.entries(values).every(([key, fields]) =>
    ['monet', 'nomand', 'latent', 'sora'].includes(key) &&
    !!fields && typeof fields === 'object' && !Array.isArray(fields) && Object.keys(fields).length <= 64 &&
    Object.entries(fields).every(([k, v]) => /^[a-z][a-zA-Z0-9]{0,63}$/.test(k) &&
      !['constructor', 'prototype'].includes(k) && visualValue(v)))
}
export function validStageRows(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 48) return false
  const [head, ...tail] = value.split('+')
  return stageRows.includes(head) && tail.length <= 2 && tail.every(row => stageFollowers.includes(row))
}
export function validFoliaDisplay(value: unknown): value is FoliaDisplay {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const data = value as FoliaDisplay
  const keys = Object.keys(foliaDisplayDefaults) as (keyof FoliaDisplay)[]
  const fonts = Object.hasOwn(data, 'fonts')
  const paired = Object.hasOwn(data, 'pair')
  const header = Object.hasOwn(data, 'headerBlur')
  const director = Object.hasOwn(data, 'director')
  const sampling = Object.hasOwn(data, 'sampling')
  if (director && !validDirector(data.director)) return false
  if (sampling && !validSampling(data.sampling)) return false
  const cinema = Object.hasOwn(data, 'cinema')
  if (cinema && !validCinema(data.cinema)) return false
  if (header && typeof data.headerBlur !== 'boolean') return false
  if (paired) {
    const pair = songPair(data.pair)
    if (!pair || !readablePair(pair) || JSON.stringify(pair) !== JSON.stringify(data.pair)) return false
  }
  if ((fonts && !validFoliaFonts(data.fonts)) ||
    Object.keys(data).length !== keys.length + Number(fonts) + Number(paired) + Number(header) + Number(cinema) + Number(director) + Number(sampling) || !keys.every(key =>
    Object.hasOwn(data, key) && typeof data[key] === typeof foliaDisplayDefaults[key])) return false
  return validBackgrounds(data.backgrounds) && Array.isArray(data.pool) && data.pool.length <= stageModes.length &&
    new Set(data.pool).size === data.pool.length && data.pool.every(id => stageModes.includes(id)) &&
    stageBackgrounds.includes(data.background) && (data.rows === 'auto' || validStageRows(data.rows)) &&
    ['auto', 'translation', 'romanization'].includes(data.content) &&
    data.opacity >= 0 && data.opacity <= 1 && data.subtitleOpacity >= 0 && data.subtitleOpacity <= 1 &&
    data.subtitleScale >= 0.5 && data.subtitleScale <= 2
}

// Repeated Next rows advance through the song. Repeating a language instead
// would make the renderer silently drop a row. Keep imported layouts readable.
export function changeStageRow(layout: string, index: number, value: string) {
  const rows = layout.split('+')
  if (index < 0 || index > rows.length || index > 2) return layout
  if (index && value === 'off') rows.splice(index)
  else {
    if (index && value !== 'next' && rows.some((row, i) => i !== index && row === value)) return layout
    rows[index] = value
    if (!index) {
      for (let i = 1; i < rows.length; i++) {
        if (rows[i] === value) rows[i] = ['translation', 'romanization'].find(key => !rows.includes(key)) ?? 'next'
      }
    }
  }
  const next = rows.join('+')
  return validStageRows(next) ? next : layout
}

// The player, wallpaper and OBS follow mode must agree on combined vs separate tracks.
export function stageTracks(p: Pick<Prefs, 'foliaDisplay' | 'romaji' | 'translation' | 'furigana' | 'style'>, lines: Line[]) {
  const { rows, content } = p.foliaDisplay
  const explicit = rows !== 'auto' || content !== 'auto'
  const roman = rows !== 'auto'
    ? rows.split('+').find(row => row === 'translation' || row === 'romanization') === 'romanization'
    : content === 'romanization' || (content === 'auto' && p.romaji && !p.translation &&
        !(p.furigana && lines.some(line => line.furigana?.length)))
  return {
    roman,
    explicit,
    translated: p.translation || rows.includes('translation') || content === 'translation',
    splitTracks: roman || rows.includes('romanization') || p.style === 'mod:kotonoha:kotonoha'
  }
}

export function stagePresentation(display: FoliaDisplay, track: string) {
  const layout = display.rows === 'auto' ? track : display.rows
  return {
    showHarmonySubtitle: display.harmony,
    harmonySubtitleBackground: display.harmonyShade,
    hideTranslationSubtitle: !display.subtitles,
    subtitleContentMode: track,
    subtitleOverlayLayout: layout + (display.upcoming ? '' : '|only'),
    subtitleOverlayOpacity: display.subtitleOpacity,
    subtitleOverlayBackground: display.shade,
    subtitleUpcomingLyricsBlur: display.blur,
    subtitleFontScale: display.subtitleScale,
    background: display.background === 'host'
      ? { transparent: true }
      : {
          mode: display.background,
          transparent: false,
          ...Object.fromEntries(Object.entries(display.backgrounds).map(([id, tuning]) => [id, { tuning }])),
          common: {
            useCoverColorBg: display.coverColor,
            opacity: display.opacity,
            disableGeometricBackground: !display.shapes,
            disableVignette: !display.vignette
          }
        }
  }
}
