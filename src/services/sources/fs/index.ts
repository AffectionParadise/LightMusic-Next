import { browse } from './browse'
import { search, decode } from './search'
import { media, link } from './playback'
import type { SourceAdapter } from '../contract'
import { recommendation } from './recommendation'

export default {
  recommendation,
  search,
  decode,
  media,
  link,
  browse,
  page(t, id) {
    return t.video
      ? 'https://5sing.kugou.com/mv/' + id + '.html'
      : 'https://5sing.kugou.com/' + id.replace('_', '/') + '.html'
  }
} satisfies SourceAdapter
