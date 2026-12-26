import { browse } from './browse'
import { search } from './search'
import { media } from './playback'
import type { SourceAdapter } from '../contract'
import { account } from './account'

export default {
  account,
  search,
  media,
  browse,
  page(_t, id) {
    return 'https://haokan.baidu.com/v?vid=' + id
  }
} satisfies SourceAdapter
