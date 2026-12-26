import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'song',
  playable: true,
  lyrics: true,
  video: false,
  order: 18,
  browse: [
    'hotSongs',
    'new',
    'suggest',
    'trends',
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
} satisfies SourceManifest
