import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'program',
  playable: true,
  lyrics: false,
  video: false,
  order: 13,
  browse: [
    'trends',
    'xmFm',
    'xmHome',
    'xmCategory',
    'xmLatest',
    'xmAnchors',
    'xmHost',
    'xmRelated',
    'xmContext',
    'xmSearch',
    'xmWindow',
    'xmFeed',
    'programSearch',
    'radio',
    'user',
    'hotRadio',
    'radioId',
    'userId'
  ]
} satisfies SourceManifest
