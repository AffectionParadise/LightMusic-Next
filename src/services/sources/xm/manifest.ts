import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'program',
  playable: true,
  lyrics: false,
  video: false,
  order: 13,
  browse: ['programSearch', 'radio', 'user', 'hotRadio', 'radioId', 'userId']
} satisfies SourceManifest
