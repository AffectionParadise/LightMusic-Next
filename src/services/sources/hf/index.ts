import { playbackTarget } from '../forumPlayback'
import { account } from './account'
import { browse } from './browse'
import { search } from './search'
import { forumAdapter } from '../forumLyrics'

export default forumAdapter({
  account,
  search,
  playbackTarget,
  browse,
  page(_t, id) {
    return 'https://www.hifiti.net/music/' + id
  }
})
