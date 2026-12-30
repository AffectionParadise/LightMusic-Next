import { browse } from './browse'
import { search } from './search'
import type { SourceAdapter } from '../contract'
import { account } from './account'
import { recommendation } from './recommendation'

export default {
  account,
  recommendation,
  search,
  directBrowse: ['artistId', 'artistPhotosId', 'radioId', 'radioPostersId'],
  browse,
  page(_t, id) {
    return 'https://music.douban.com/subject/' + id + '/'
  }
} satisfies SourceAdapter
