import { hints } from './hints'
import { search, decode } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import { migu as browse } from './browse'
import type { SourceAdapter } from '../contract'

export default {
  hints,
  search,
  decode,
  lyrics,
  media,
  browse,
  page(_t, id) {
    return 'https://music.migu.cn/v3/music/song/' + id
  }
} satisfies SourceAdapter
