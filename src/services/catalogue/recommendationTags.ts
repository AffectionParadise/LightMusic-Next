import { isRecommendation, presetTags, type TagParams } from '../../shared/recommendations'
import { clearPlaylistTags } from './playlistTags'
import { clearFeedRows } from './tagResults'
import { clearRadioGroups } from './radioGroups'
import { sourcesFor } from '../../shared/catalogue'
import { fetchTagFeed, type FeedName, type TagFeed } from './tagFeeds'

// Match the Java registration order. Reuse a shared feed across sections without
// losing the target module or conflating two APIs on the same source.
export const loaders: Record<string, readonly [string, FeedName][]> = {
  recommended: [
    ['STYLE_PLAYLIST_NC', 'styles'],
    ['RECOMMEND_CAT_PLAYLIST_KG', 'kgLists'],
    ['NEW_PLAYLIST_QQ', 'qqLists'],
    ['NEW_PLAYLIST_ME', 'meLists'],
    ['NEW_PLAYLIST_FS', 'fsLists']
  ],
  hot: [
    ['HIGH_QUALITY_PLAYLIST_NC', 'ncQuality'],
    ['PICKED_PLAYLIST_NC', 'ncLists'],
    ['TOP_PLAYLIST_KG', 'kgLists'],
    ['IP_PLAYLIST_KG', 'kgIp'],
    ['CAT_PLAYLIST_QQ', 'qqLists'],
    ['CAT_PLAYLIST_KW', 'kwLists'],
    ['CAT_PLAYLIST_MG', 'mgLists'],
    ['CAT_PLAYLIST_QI', 'qiLists'],
    ['CAT_PLAYLIST_ME', 'meLists'],
    ['EXP_PLAYLIST_ME', 'meExplore'],
    ['HOT_PLAYLIST_FS', 'fsLists']
  ],
  hotSongs: [
    ['STYLE_HOT_SONG_NC', 'styles'],
    ['THEME_SONG_KG', 'kgThemes'],
    ['FM_SONG_KG', 'kgRadio'],
    ['IP_SONG_KG', 'kgIp']
  ],
  new: [
    ['STYLE_NEW_SONG_NC', 'styles'],
    ['STYLE_SONG_KG', 'kgStyle'],
    ['THEME_PLAYLIST_SONG_KG', 'kgThemeLists'],
    ['RECOMMEND_NEW_SONG_FS', 'fsNew']
  ],
  newAlbum: [
    ['STYLE_ALBUM_NC', 'styles'],
    ['IP_ALBUM_KG', 'kgIp'],
    ['CAT_ALBUM_DB', 'dbAlbums']
  ],
  singers: [
    ['STYLE_ARTIST_NC', 'styles'],
    ['IP_ARTIST_KG', 'kgIp'],
    ['ARTIST_RANK_QQ', 'artists']
  ],
  hotRadio: [
    ['CAT_HOT_RADIO_NC', 'ncRadio'],
    ['CAT_REC_RADIO_NC', 'ncStations'],
    ['CAT_RADIO_MG', 'mgRadio'],
    ['CAT_RADIO_XM', 'xmCategories'],
    ['RANK_RADIO_XM', 'xmRanks'],
    ['CAT_RADIO_ME', 'meRadio'],
    ['CAT_RADIO_DB', 'dbMovies'],
    ['CAT_GAME_RADIO_DB', 'dbGames']
  ],
  program: [
    ['EXP_PROGRAM_ME', 'meExplore'],
    ['INDEX_CAT_PROGRAM_ME', 'mePrograms']
  ],
  mvTop: [
    ['RECOMMEND_MV_KG', 'kgVideo'],
    ['IP_MV_KG', 'kgIp'],
    ['RECOMMEND_MV_QQ', 'qqMv'],
    ['POP_SERIES_VIDEO_BI', 'biWeekly'],
    ['VIDEO_FA', 'faVideo'],
    ['VIDEO_FA', 'faLive'],
    ['VIDEO_LZ', 'lzVideo']
  ]
}
type Slot = { data?: TagFeed; due: number; failures: number; pending?: Promise<void> }
type Table = Map<string, Map<string, TagParams>>
const cache = new Map<FeedName, Slot>()
export const cachedTagFeeds = () => cache.size
export function clearTagCache() {
  cache.clear()
  clearFeedRows()
  clearRadioGroups()
  clearPlaylistTags()
}
async function refresh(name: FeedName, force: boolean) {
  const item: Slot = cache.get(name) ?? { due: 0, failures: 0 }
  cache.set(name, item)
  if (item.pending) return item.pending
  if (!force && item.due > Date.now()) return
  // A cancelled view cannot abort a shared request used by another tab.
  item.pending = fetchTagFeed(name, AbortSignal.timeout(6000))
    .then(
      (data) => {
        item.data = data
        item.failures = 0
        item.due = Date.now() + 21600000
      },
      () => {
        item.due = Date.now() + 60000 * 2 ** Math.min(item.failures++, 5)
      }
    )
    .finally(() => {
      item.pending = undefined
    })
  return item.pending
}
const artistSites = ['QQ', 'NC', 'QI', 'ME']
function applies(source: string, module: string, feed: FeedName) {
  return (
    source === 'ALL' || (feed === 'artists' ? artistSites.includes(source) : module.endsWith('_' + source))
  )
}
export function snapshot(kind: string, source: string) {
  const table: Table = new Map()
  const failures = new Set<string>()
  if (!isRecommendation(kind)) return { table, failed: [] }
  for (const s of source === 'ALL' ? sourcesFor(kind) : [source]) {
    const site = new Map(Object.entries(presetTags(s, kind)))
    // Kuwo accepts a literal prefix, independent of QQ's numeric index table.
    if (s === 'KW' && kind === 'singers')
      for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')
        site.set(letter, { ALL_ARTIST_KW: '0 ' + letter })
    table.set(s, site)
    for (const [module, feed] of loaders[kind]) {
      if (!applies(s, module, feed)) continue
      const slot = cache.get(feed)
      if (slot?.failures) failures.add(s)
      if (!slot?.data) continue
      for (const [name, value] of slot.data) {
        let params: TagParams = { [module]: value }
        if (feed === 'qqMv') params = { RECOMMEND_MV_QQ: '15', RECOMMEND_MV_QQ_2: value }
        if (feed === 'artists' && s !== 'QQ') {
          if (!/^[A-Z#]$/i.test(name)) continue
          const letter = name.toUpperCase()
          if (s === 'NC') params = { CAT_ARTIST_NC: '-1 -1 ' + (letter === '#' ? 0 : letter.charCodeAt(0)) }
          if (s === 'QI') params = { CAT_ARTIST_QI: (letter === '#' ? 'other' : letter) + '  ' }
          if (s === 'ME') params = { CAT_CV_ME: String(letter === '#' ? 0 : letter.charCodeAt(0) - 64) }
        }
        site.set(name, { ...site.get(name), ...params })
      }
    }
  }
  return { table, failed: [...failures] }
}
export async function loadTagTable(kind: string, source: string, force = false) {
  if (!isRecommendation(kind)) throw Error('source')
  const jobs = loaders[kind].filter(([module, feed]) => applies(source, module, feed))
  if (force) {
    if (jobs.some(([, name]) => name === 'xmRanks' || name === 'xmCategories')) clearRadioGroups()
    if (jobs.some(([, name]) => ['qqLists', 'kwLists', 'meLists'].includes(name))) clearPlaylistTags()
  }
  await Promise.all(jobs.map(([, name]) => refresh(name, force)))
  return snapshot(kind, source)
}
export async function tagOptions(kind: string, source: string, force = false) {
  const { table, failed } = await loadTagTable(kind, source, force)
  const tags = [...new Set([...table.values()].flatMap((site) => [...site.keys()]))].filter(Boolean)
  return { tags, failed }
}
