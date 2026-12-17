import { hints } from './hints'
import { browse } from './browse'
import { search, decode } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  hints,
  search,
  decode,
  lyrics,
  media,
  browse,
  page(_t, id) {
    return 'https://www.kuwo.cn/play_detail/' + id
  }
} satisfies SourceAdapter
