import { browse } from './browse'
import { search } from './search'
import { media } from './playback'
import { favoriteVideos, recommendation } from './videos'
import { playlistInfo } from './playlists'
import type { SourceAdapter } from '../contract'

export default {
  search,
  media,
  browse,
  directBrowse: ['related'],
  recommendation,
  favoriteVideos,
  playlistInfo,
  page(_t, id) {
    return 'https://www.yinyuetai.com/watch/' + id
  }
} satisfies SourceAdapter
