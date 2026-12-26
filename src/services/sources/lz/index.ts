import { browse } from './browse'
import { search, searchPage } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'
import { account } from './account'

export default {
  account,
  search,
  searchPage,
  lyrics,
  media,
  browse,
  page(t, id) {
    const slug = String(t.remote?.slug || '')
    return (
      'https://www.lizhinb.com/' +
      (t.video ? 'video/' : t.album === '专辑' ? 'album/' : 'gequ/') +
      (/^[a-z0-9_-]{1,120}$/i.test(slug) ? slug : id)
    )
  }
} satisfies SourceAdapter
