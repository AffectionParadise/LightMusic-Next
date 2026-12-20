import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'song',
  playable: true,
  lyrics: true,
  video: true,
  order: 3,
  hotChart: '16',
  browse: [
    'trends',
    'tags',
    'byTag',
    'hotSongs',
    'singers',
    'hotRadio',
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
  ]
} satisfies SourceManifest
