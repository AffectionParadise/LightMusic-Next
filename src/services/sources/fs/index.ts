import { browse } from './browse'
import { search, decode } from './search'
import { media, link } from './playback'
import type { SourceAdapter } from '../contract'
import { account } from './account'
import { recommendation } from './recommendation'

export default {
  account,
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
