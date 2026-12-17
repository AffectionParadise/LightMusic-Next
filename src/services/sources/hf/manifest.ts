import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'song',
  playable: true,
  lyrics: true,
  video: false,
  order: 10,
  browse: ['new', 'hotSongs']
} satisfies SourceManifest
