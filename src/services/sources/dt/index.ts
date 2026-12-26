import { browse } from './browse'
import { search } from './search'
import type { SourceAdapter } from '../contract'
import { account } from './account'

export default {
  account,
  search,
  browse,
  page(_t, id) {
    return 'https://www.duitang.com/album/?id=' + id
  }
} satisfies SourceAdapter
