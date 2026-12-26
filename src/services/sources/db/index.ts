import { browse } from './browse'
import { search } from './search'
import type { SourceAdapter } from '../contract'
import { recommendation } from './recommendation'

export default {
  recommendation,
  search,
  browse,
  page(_t, id) {
    return 'https://music.douban.com/subject/' + id + '/'
  }
} satisfies SourceAdapter
