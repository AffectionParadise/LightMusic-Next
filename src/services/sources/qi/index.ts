import { hints } from './hints'
import { browse } from './browse'
import { search, decode } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'
import { account } from './account'

export default {
  account,
  hints,
  search,
  decode,
  lyrics,
  media,
  browse,
  directBrowse: ['related'],
  page(t, id) {
    return 'https://music.91q.com/' + (t.video ? 'mv/' : 'song/') + id
  }
} satisfies SourceAdapter
