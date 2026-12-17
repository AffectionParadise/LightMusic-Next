import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'other',
  playable: true,
  lyrics: true,
  video: true,
  order: 7,
  browse: ['newAlbum', 'album', 'albumId', 'lzId', 'mvTop']
} satisfies SourceManifest
