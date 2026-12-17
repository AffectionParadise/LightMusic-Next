import { hints } from './hints'
import { browse, albumFields } from './browse'
import { search, decode } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  hints,
  albumFields,
  search,
  decode,
  lyrics,
  media,
  browse,
  page(t, id) {
    return 'https://y.qq.com/n/ryqq/' + (t.video ? 'mv' : 'songDetail') + '/' + id
  }
} satisfies SourceAdapter
