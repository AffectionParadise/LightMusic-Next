import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'song',
  playable: true,
  lyrics: true,
  video: true,
  order: 1,
  hotChart: '8888',
  browse: [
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
  ]
} satisfies SourceManifest
