import { browse } from './browse'
import { search } from './search'
import { media } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  search,
  media,
  browse,
  page(_t, id) {
    return 'https://www.yinyuetai.com/watch/' + id
  }
} satisfies SourceAdapter
