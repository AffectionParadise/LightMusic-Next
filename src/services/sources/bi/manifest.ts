import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'other',
  playable: true,
  lyrics: true,
  video: true,
  order: 6,
  browse: [
    'rank',
    'rankId',
    'suggest',
    'trends',
    'biliInfoId',
    'partsId',
    'recommended',
    'hot',
    'allPlaylists',
    'mvTop',
    'playlistId',
    'mv',
    'user'
  ]
} satisfies SourceManifest
