import { browse } from './browse'
import { videoPart } from '../../../shared/related'
import { search } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  search,
  lyrics,
  media,
  browse,
  page(t, id) {
    const part = t.video && t.source === 'BI' && videoPart(id)
    if (part) return 'https://www.bilibili.com/video/' + part.bvid + '?p=' + part.page
    return 'https://www.bilibili.com/' + (t.video ? 'video/' : 'audio/au') + id
  }
} satisfies SourceAdapter
