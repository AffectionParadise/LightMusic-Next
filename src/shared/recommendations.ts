// A Java tag can feed several different requests at the same source.
// Parameter spaces are significant, e.g. 5sing's "style language" pair.
import presets from './recommendationPresets.json'
import extras from './recommendationCodes.json'

export type TagParams = Readonly<Record<string, string>>
type Table = Record<string, Record<string, Record<string, TagParams>>>
const groups: Table = { ...presets, new: { ...presets.new }, hotSongs: { ...presets.hotSongs } }
for (const kind of ['new', 'hotSongs'] as const) {
  const fs = (groups[kind].FS = { ...groups[kind].FS })
  for (const [name, value] of Object.entries(extras[kind].FS))
    if (name) fs[name] = { ...fs[name], DIRECTORY_FS: value }
}
// Keep the chronological MV-only landing page. Expose Java's channel 0 explicitly.
groups.mvTop = { ...presets.mvTop, KG: { ...presets.mvTop.KG, 全部频道: presets.mvTop.KG[''] } }
export const isRecommendation = (kind: string) => Object.hasOwn(groups, kind)
export const isMusicHall = (kind: string) =>
  isRecommendation(kind) || ['rank', 'allPlaylists', 'latestPlaylists', 'rising', 'newRadio'].includes(kind)
export function presetTags(source: string, kind: string): Readonly<Record<string, TagParams>> {
  return isRecommendation(kind) && Object.hasOwn(groups[kind], source) ? groups[kind][source] : {}
}
export function recommendationTags(source: string, kind: string) {
  if (!isRecommendation(kind)) return []
  const sites = source === 'ALL' ? Object.values(groups[kind]) : [presetTags(source, kind)]
  return [...new Set(sites.flatMap((t) => Object.keys(t)))].filter(Boolean)
}
export function recommendationParam(source: string, kind: string, term: string) {
  const site = presetTags(source, kind)
  const row = Object.hasOwn(site, term) ? site[term] : site['']
  if (source === 'FS' && (kind === 'new' || kind === 'hotSongs'))
    return row?.DIRECTORY_FS ?? extras[kind].FS['']
  if (source === 'NC' && kind === 'singers') return row?.CAT_ARTIST_NC ?? '-1 -1 -1'
  if (source === 'NC' && kind === 'mvTop') return term ? (row?.MV_RANK_NC ?? '') : ''
  if (source === 'QQ' && kind === 'mvTop') return row?.NEW_MV_QQ ?? 'all'
  if (source === 'KG' && kind === 'mvTop') return ''
  return Object.values(row || {})[0] ?? ''
}
