import { browse } from './browse'
import { search, clearCatalogue } from './search'
import { media } from './playback'
import { favoriteVideos as artistVideos, recommendation } from './videos'
import { playlistInfo, recommended, playlistVideos } from './playlists'
import type { SourceAdapter } from '../contract'

export default {
  search,
  clearCatalogue,
  media,
  browse,
  directBrowse: ['related'],
  recommendation,
  favoriteVideos: (saved, page, signal, lists) =>
    lists ? playlistVideos(saved, page, signal, lists) : artistVideos(saved, page, signal),
  playlistInfo,
  websitePlaylists: recommended,
  page(_t, id) {
    return 'https://www.yinyuetai.com/watch/' + id
  }
} satisfies SourceAdapter
