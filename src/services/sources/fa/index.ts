import { account } from './account'
import { browse } from './browse'
import { lyrics } from './lyrics'
import { search, searchPage } from './search'
import { media, link } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  account,
  search,
  searchPage,
  lyrics,
  media,
  link,
  browse,
  page(t, id) {
    return t.video ? 'https://www.chatcyf.com/topics/' + id + '/' : 'https://www.chatcyf.com/radio/'
  }
} satisfies SourceAdapter
