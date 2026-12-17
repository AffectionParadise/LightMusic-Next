import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'song',
  playable: true,
  lyrics: false,
  video: true,
  order: 17,
  browse: ['hot', 'mvTop', 'playlist', 'playlistId', 'user', 'hotSongs', 'new', 'recommended']
} satisfies SourceManifest
