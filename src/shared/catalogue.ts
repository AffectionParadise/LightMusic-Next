import { profileTabs, subPages } from './profiles'
import { relatedKinds } from './related'
import { commentKinds } from './comments'
import { channels, sourceManifest, installedSources } from './sources'
import { presetTags } from './recommendations'

export const browseKinds = [
  ...subPages,
  'rank',
  'allPlaylists',
  'latestPlaylists',
  'recommended',
  'hot',
  'rising',
  'new',
  'newAlbum',
  'singers',
  'hotRadio',
  'newRadio',
  'program',
  'mvTop',
  'hotSongs',
  'tags',
  'trends',
  'suggest',
  'comments',
  'related',
  'byTag',
  'lzId',
  'biliInfoId',
  'partsId',
  'kgBooksId',
  'kgPeriodId',
  'kgAlbumsId',
  'kgCollaboratorsId',
  'kgSheetsId',
  'kgChartsId',
  'kgRecentId',
  'kgVideosId',
  'kgBookSearch',
  'qqVersionsId',
  'qqSongsId',
  'qqCreditsId',
  'qqMomentsId',
  'qqAlbumsId',
  'qqVideosId',
  'qqLists',
  'qqRadar',
  'qqFeed',
  'xmFm', 'xmHome', 'xmCategory', 'xmLatest', 'xmAnchors', 'xmHost', 'xmRelated', 'xmContext', 'xmSearch', 'xmWindow', 'xmFeed',
  'qiRadio',
  'qiBanners',
  'qiArtists',
  'qiVideos',
  'qiOverview',
  'qqShowSearch',
  'songVideosId',
  'lyricSearch',
  'programSearch',
  'playlist',
  'album',
  'artist',
  'user',
  'radio',
  'mv',
  'playlistId',
  'rankId',
  'albumId',
  'artistId',
  'radioId',
  'userId'
] as const
export type BrowseKind = (typeof browseKinds)[number]
export const cataloguePageSize = (source: string, kind: string) =>
  source === 'NC' && kind === 'programSearch' ? 20 : 30

export const directory: Partial<Record<keyof typeof channels, readonly BrowseKind[]>> = Object.fromEntries(
  installedSources
    .map((id) => [id, sourceManifest(id)!] as const)
    .sort((a, b) => a[1].order - b[1].order)
    .map(([id, manifest]) => [id, manifest.browse])
)
// Search result interleaving follows the order of the Java search tasks.
// Keep extension sources after those tasks, without reordering recommendation tabs.
const searchOrder: Partial<Record<BrowseKind, string[]>> = {
  artist: ['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'ME', 'DB', 'QS'],
  album: ['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'DB', 'DT', 'QS', 'LZ'],
  mv: ['NC', 'KG', 'QQ', 'KW', 'MG', 'HK', 'BI', 'YY'],
  user: ['NC', 'QQ', 'XM', 'ME', 'FS', 'HK', 'DB', 'DT', 'BI'],
  programSearch: ['NC', 'XM', 'ME', 'QQ'],
  radio: ['NC', 'XM', 'ME', 'DB']
}
export function sourcesFor(kind: string) {
  const keys = Object.entries(directory)
    .filter(([source, kinds]) => kinds.includes(kind as BrowseKind) || profileTabs(source, kind).length > 0)
    .map(([key]) => key)
  const order = searchOrder[kind as BrowseKind]
  if (!Array.isArray(order)) return keys
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length)
  return keys.sort((a, b) => rank(a) - rank(b))
}
export function supports(source: string, kind: string) {
  if (kind === 'saved') return true
  if (source !== 'ALL' && !sourceManifest(source)) return false
  if (profileTabs(source, kind).length) return true
  if (kind === 'related') return Object.hasOwn(relatedKinds, source)
  if (kind === 'comments') return Object.hasOwn(commentKinds, source)
  const keys = sourcesFor(kind)
  return source === 'ALL' ? keys.length > 0 : keys.includes(source)
}
export const sourceName = (source?: string) =>
  channels[source as keyof typeof channels] || source || channels.NC
export function pageable(source: string, kind: string): boolean {
  if (source !== 'ALL' && !sourceManifest(source)) return false
  if (source === 'ALL') return !kind.endsWith('Id') && sourcesFor(kind).some((s) => pageable(s, kind))
  if (profileTabs(source, kind).length)
    return !(
      (source === 'NC' && kind === 'userRadiosId') ||
      kind === 'radioArtistsId' ||
      kind === 'userRecommendedId'
    )
  // Empty-key Java modules can paginate even if the old landing page was fixed.
  if (presetTags(source, kind)['']) return true
  if (
    [
      'lyricSearch',
      'programSearch',
      'playlist',
      'artist',
      'album',
      'user',
      'artistId',
      'mv',
      'byTag',
      'radio',
      'singers'
    ].includes(kind)
  )
    return true
  if (source === 'NC')
    return [
      'userId',
      'songVideosId',
      'radioId',
      'program',
      'mvTop',
      'hotRadio',
      'newRadio',
      'new',
      'newAlbum',
      'albumId',
      'playlistId',
      'rankId',
      'hotSongs',
      'rising'
    ].includes(kind)
  return (
    (
      {
        QI: ['mvTop', 'newAlbum', 'hotSongs', 'hot', 'rankId', 'playlistId', 'albumId'],
        KG: [
          'kgBooksId',
          'kgPeriodId',
          'kgChartsId',
          'kgAlbumsId',
          'kgSheetsId',
          'kgRecentId',
          'kgVideosId',
          'kgBookSearch',
          'related',
          'hotSongs',
          'new',
          'newAlbum',
          'hot',
          'playlistId',
          'albumId',
          'rankId',
          'mvTop',
          'rising'
        ],
        QQ: [
          'hot', 'hotSongs', 'playlistId', 'rankId', 'albumId', 'rising', 'newAlbum',
          'qqRadar', 'qqShowSearch', 'qqVideosId', 'qqAlbumsId'
        ],
        KW: ['hotSongs', 'mvTop', 'recommended', 'hot', 'albumId', 'playlistId', 'rankId', 'new', 'rising'],
        HK: ['mvTop'],
        YY: ['mvTop', 'recommended', 'playlistId'],
        MG: ['latestPlaylists', 'new', 'newAlbum', 'albumId', 'radioId', 'hotSongs', 'rankId', 'playlistId', 'hot'],
        ME: ['hot', 'hotRadio', 'newRadio', 'userId', 'playlistId', 'rankId'],
        QS: ['playlistId', 'albumId', 'recommended', 'hot'],
        BI: ['rank', 'partsId', 'mvTop', 'playlistId', 'hot', 'recommended', 'allPlaylists'],
        DB: ['hotRadio', 'newAlbum'],
        FS: ['hot', 'recommended', 'mvTop', 'new', 'hotSongs', 'playlistId'],
        FA: ['hotSongs', 'mvTop'],
        DT: ['newAlbum', 'albumId'],
        LZ: ['mvTop', 'newAlbum', 'albumId'],
        XM: ['radioId', 'hotRadio', 'userId', 'xmFm', 'xmCategory', 'xmLatest', 'xmAnchors', 'xmSearch', 'xmHome', 'xmFeed'],
        GG: ['hotSongs', 'new'],
        HF: ['hotSongs', 'new']
      } as Record<string, string[]>
    )[source]?.includes(kind) ?? false
  )
}
