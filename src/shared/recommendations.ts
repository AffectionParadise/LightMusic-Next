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
// These are separate catalogues, not extra requests for the default landing page.
const feeds: Record<string, Record<string, Record<string, string>>> = {
  new: { NC: { 推荐新歌: 'ncSongs' }, KG: { 首页发现: 'kgDiscovery' } },
  newAlbum: {
    NC: { 最新专辑: 'ncAlbums', 数字新碟: 'ncDigital' },
    QI: { 首页专辑: 'qiHome', 秀动发行: 'qiShow' }
  },
  program: { NC: { 推荐节目: 'ncPrograms', '24 小时节目榜': 'ncHours', 节目榜: 'ncChart' } },
  mvTop: {
    NC: { '推荐 MV': 'ncMv', '独家 MV': 'ncExclusive' },
    BI: { 入站必刷: 'biPrecious' },
    HK: { 猜你喜欢: 'hkGuess' }
  },
  hotRadio: {
    NC: { 热门电台: 'ncHot', 推荐电台: 'ncRadio', 付费电台榜: 'ncPaid', 礼赠电台: 'ncGifts' },
    ME: { 打赏周榜: 'meWeek', 打赏月榜: 'meMonth', 打赏总榜: 'meAll', 夏季专题: 'meSummer' }
  },
  recommended: { KG: { 音效歌单: 'kgEffects' }, MG: { 歌单广场: 'mgSquare' } }
}
for (const [kind, sites] of Object.entries(feeds)) {
  groups[kind] = { ...groups[kind] }
  for (const [site, entries] of Object.entries(sites)) {
    const tags = { ...groups[kind][site] }
    for (const [label, code] of Object.entries(entries)) tags[label] = { CATALOGUE_FEED: code }
    groups[kind][site] = tags
  }
}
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
