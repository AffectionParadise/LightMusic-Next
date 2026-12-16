import { profileTabs, subPages } from './profiles'
import { relatedKinds } from './related'
import { commentKinds } from './comments'
import { channels } from './sources'
import { presetTags } from './recommendations'

export const browseKinds = [
  ...subPages,
  'rank',
  'allPlaylists',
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
  'partsId',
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
export const directory: Partial<Record<keyof typeof channels, readonly BrowseKind[]>> = {
  NC: browseKinds.filter(
    (x) => x !== 'allPlaylists' && x !== 'partsId' && x !== 'lzId' && !subPages.some((k) => k === x)
  ),
  KG: [
    'lyricSearch',
    'tags',
    'byTag',
    'hotSongs',
    'trends',
    'suggest',
    'rank',
    'recommended',
    'hot',
    'rising',
    'new',
    'singers',
    'newAlbum',
    'mvTop',
    'playlist',
    'artist',
    'album',
    'mv',
    'rankId',
    'playlistId',
    'albumId',
    'artistId'
  ],
  QQ: [
    'songVideosId',
    'trends',
    'tags',
    'byTag',
    'hotSongs',
    'hot',
    'newRadio',
    'radioId',
    'lyricSearch',
    'suggest',
    'rank',
    'recommended',
    'new',
    'rising',
    'newAlbum',
    'singers',
    'mvTop',
    'playlist',
    'artist',
    'album',
    'mv',
    'user',
    'rankId',
    'playlistId',
    'albumId',
    'artistId'
  ],
  KW: [
    'trends',
    'tags',
    'byTag',
    'hotSongs',
    'singers',
    'mvTop',
    'suggest',
    'rank',
    'recommended',
    'hot',
    'rising',
    'new',
    'playlist',
    'artist',
    'album',
    'mv',
    'rankId',
    'playlistId',
    'artistId',
    'albumId'
  ],
  MG: [
    'trends',
    'lyricSearch',
    'suggest',
    'hotSongs',
    'singers',
    'newRadio',
    'hotRadio',
    'radioId',
    'artist',
    'album',
    'playlist',
    'artistId',
    'rank',
    'recommended',
    'hot',
    'new',
    'newAlbum',
    'rankId',
    'playlistId',
    'albumId'
  ],
  ME: [
    'programSearch',
    'tags',
    'byTag',
    'rank',
    'rankId',
    'recommended',
    'hot',
    'program',
    'singers',
    'hotRadio',
    'newRadio',
    'radio',
    'artist',
    'user',
    'userId',
    'radioId',
    'playlistId',
    'artistId'
  ],
  BI: ['partsId', 'recommended', 'hot', 'allPlaylists', 'mvTop', 'playlistId', 'mv', 'user'],
  LZ: ['newAlbum', 'album', 'albumId', 'lzId', 'mvTop'],
  FA: ['hotSongs', 'mvTop'],
  GG: ['new', 'hotSongs'],
  HF: ['new', 'hotSongs'],
  DB: ['radio', 'hotRadio', 'newAlbum', 'album', 'artist', 'user', 'radioId'],
  DT: ['newAlbum', 'album', 'user', 'albumId'],
  XM: ['programSearch', 'radio', 'user', 'hotRadio', 'radioId', 'userId'],
  QI: [
    'suggest',
    'hot',
    'rank',
    'rankId',
    'newAlbum',
    'singers',
    'album',
    'artist',
    'new',
    'mvTop',
    'recommended',
    'playlistId',
    'albumId',
    'artistId'
  ],
  HK: ['mv', 'mvTop', 'user'],
  YY: ['mv'],
  FS: ['hot', 'mvTop', 'playlist', 'playlistId', 'user', 'hotSongs', 'new', 'recommended'],
  QS: [
    'suggest',
    'hot',
    'playlist',
    'album',
    'artist',
    'rank',
    'recommended',
    'playlistId',
    'rankId',
    'albumId',
    'artistId'
  ]
}
// Search result interleaving follows the order of the Java search tasks.
// Keep extension sources after those tasks, without reordering recommendation tabs.
const searchOrder: Partial<Record<BrowseKind, string[]>> = {
  artist: ['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'ME', 'DB', 'QS'],
  album: ['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'DB', 'DT', 'QS', 'LZ'],
  mv: ['NC', 'KG', 'QQ', 'KW', 'HK', 'BI', 'YY'],
  user: ['NC', 'QQ', 'XM', 'ME', 'FS', 'HK', 'DB', 'DT', 'BI'],
  programSearch: ['NC', 'XM', 'ME'],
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
  if (profileTabs(source, kind).length) return true
  if (kind === 'related') return Object.hasOwn(relatedKinds, source)
  if (kind === 'comments') return Object.hasOwn(commentKinds, source)
  if (kind === 'saved') return true
  const keys = sourcesFor(kind)
  return source === 'ALL' ? keys.length > 0 : keys.includes(source)
}
export const sourceName = (source?: string) =>
  channels[source as keyof typeof channels] || source || channels.NC
export function pageable(source: string, kind: string): boolean {
  if (source === 'ALL') return !kind.endsWith('Id') && sourcesFor(kind).some((s) => pageable(s, kind))
  if (profileTabs(source, kind).length)
    return !((source === 'NC' && kind === 'userRadiosId') || kind === 'radioArtistsId')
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
        QI: ['mvTop', 'newAlbum', 'hot', 'rankId', 'playlistId', 'albumId'],
        KG: ['hotSongs', 'new', 'newAlbum', 'hot', 'playlistId', 'albumId', 'rankId', 'mvTop', 'rising'],
        QQ: ['hot', 'hotSongs', 'playlistId', 'rankId', 'albumId', 'rising', 'newAlbum'],
        KW: ['hotSongs', 'mvTop', 'recommended', 'hot', 'albumId', 'playlistId', 'rankId', 'new', 'rising'],
        HK: ['mvTop'],
        MG: ['newAlbum', 'albumId', 'radioId', 'hotSongs', 'rankId', 'playlistId', 'hot'],
        ME: ['hot', 'hotRadio', 'newRadio', 'userId', 'playlistId', 'rankId'],
        QS: ['playlistId', 'albumId'],
        BI: ['partsId', 'mvTop', 'playlistId', 'hot', 'recommended', 'allPlaylists'],
        DB: ['hotRadio', 'newAlbum'],
        FS: ['hot', 'recommended', 'mvTop', 'new', 'hotSongs', 'playlistId'],
        FA: ['hotSongs', 'mvTop'],
        DT: ['newAlbum', 'albumId'],
        LZ: ['mvTop', 'newAlbum', 'albumId'],
        XM: ['radioId', 'hotRadio', 'userId'],
        GG: ['hotSongs', 'new'],
        HF: ['hotSongs', 'new']
      } as Record<string, string[]>
    )[source]?.includes(kind) ?? false
  )
}
