import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'other',
  playable: false,
  lyrics: false,
  video: false,
  order: 11,
  browse: ['radio', 'hotRadio', 'newAlbum', 'album', 'artist', 'user', 'radioId']
} satisfies SourceManifest
