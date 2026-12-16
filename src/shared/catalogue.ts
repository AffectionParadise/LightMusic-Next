import { profileTabs, subPages } from './profiles'
import { relatedKinds } from './related'
import { commentKinds } from './comments'
import { channels } from './sources'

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
  NC: browseKinds.filter((x) => x !== 'allPlaylists' && x !== 'partsId' && x !== 'lzId' && !subPages.some((k) => k === x)),
  KG: [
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
  BI: ['partsId','recommended', 'hot', 'allPlaylists', 'mvTop', 'playlistId', 'mv', 'user'],
  LZ: ['newAlbum', 'album', 'albumId', 'lzId', 'mvTop'],
  FA: ['hotSongs', 'mvTop'],
  GG: ['new', 'hotSongs'],
  HF: ['new', 'hotSongs'],
  DB: ['radio', 'hotRadio', 'newAlbum', 'album', 'artist', 'user', 'radioId'],
  DT: ['newAlbum', 'album', 'user', 'albumId'],
  XM: ['programSearch', 'radio', 'user', 'hotRadio', 'radioId', 'userId'],
  QI: [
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
export const sourcesFor = (kind: string) =>
  Object.entries(directory)
    .filter(([source, kinds]) => kinds.includes(kind as BrowseKind)||profileTabs(source,kind).length>0)
    .map(([key]) => key)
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
  if (profileTabs(source, kind).length) return !((source === 'NC' && kind === 'userRadiosId')||kind==='radioArtistsId'||(kind==='radioId'&&source==='ME'))
  if (kind === 'singers' && source === 'KW') return false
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
      'radioId',
      'program',
      'mvTop',
      'hotRadio',
      'newRadio',
      'new',
      'newAlbum',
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
        KW: ['hotSongs', 'mvTop', 'recommended', 'hot', 'playlistId', 'rankId', 'new', 'rising'],
        HK: ['mvTop'],
        MG: ['newAlbum', 'radioId', 'hotSongs', 'rankId', 'playlistId', 'hot'],
        ME: ['hot', 'hotRadio', 'newRadio', 'userId'],
        BI: ['partsId','mvTop', 'playlistId', 'hot', 'recommended', 'allPlaylists'],
        DB: ['hotRadio', 'newAlbum'],
        FS: ['hot', 'recommended', 'mvTop', 'new', 'hotSongs'],
        FA: ['hotSongs', 'mvTop'],
        DT: ['newAlbum', 'albumId'],
        LZ: ['mvTop', 'newAlbum'],
        XM: ['radioId', 'hotRadio', 'userId'],
        GG: ['hotSongs', 'new'],
        HF: ['hotSongs', 'new']
      } as Record<string, string[]>
    )[source]?.includes(kind) ?? false
  )
}
