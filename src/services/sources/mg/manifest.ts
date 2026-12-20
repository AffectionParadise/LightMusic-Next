import type { SourceManifest } from '../../../shared/sources'
export default {
  group: 'song',
  playable: true,
  lyrics: true,
  video: true,
  order: 4,
  browse: [
    'trends',
    'lyricSearch',
    'suggest',
    'hotSongs',
    'singers',
    'newRadio',
    'hotRadio',
    'radioId',
    'mv',
    'artist',
    'album',
    'playlist',
    'artistId',
    'rank',
    'recommended',
    'hot',
    'latestPlaylists',
    'new',
    'newAlbum',
    'rankId',
    'playlistId',
    'albumId'
  ]
} satisfies SourceManifest
