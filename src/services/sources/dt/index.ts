import { browse } from './browse'
import { search } from './search'
import type { SourceAdapter } from '../contract'

export default {
  search,
  browse,
  page(_t, id) {
    return 'https://www.duitang.com/album/?id=' + id
  }
} satisfies SourceAdapter
