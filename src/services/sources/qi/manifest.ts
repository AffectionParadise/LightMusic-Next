import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'song',
  playable: true,
  lyrics: true,
  video: true,
  order: 14,
  browse: [
    'suggest',
    'hot',
    'rank',
    'rankId',
    'newAlbum',
    'singers',
    'album',
    'artist',
    'new',
    'mvTop',
    'hotSongs',
    'qiRadio',
    'qiBanners',
    'qiArtists',
    'qiVideos',
    'qiOverview',
    'related',
    'recommended',
    'playlistId',
    'albumId',
    'artistId'
  ]
} satisfies SourceManifest
