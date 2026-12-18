import { hints } from './hints'
import { browse } from './browse'
import { search, decode, enrich } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  hints,
  search,
  decode,
  enrich,
  lyrics,
  media,
  browse,
  page(_t, id) {
    return 'https://www.qishui.com/share/track?track_id=' + id
  }
} satisfies SourceAdapter
