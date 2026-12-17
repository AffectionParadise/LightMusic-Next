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
    return t.video
      ? 'https://www.kugou.com/mvweb/html/mv_' + id + '.html'
      : 'https://www.kugou.com/song/#hash=' +
          (/^[a-f0-9]{32}$/i.test(String(t.remote?.hash)) ? t.remote?.hash : id)
  }
} satisfies SourceAdapter
