import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'program',
  playable: true,
  lyrics: true,
  video: false,
  order: 5,
  browse: [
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
  ]
} satisfies SourceManifest
