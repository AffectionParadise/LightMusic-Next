import { playbackTarget } from '../forumPlayback'
import { browse } from './browse'
import { search } from './search'
import { forumAdapter } from '../forumLyrics'
import { account } from './account'

export default forumAdapter({
  account,
  search,
  playbackTarget,
  browse,
  page(_t, id) {
    return 'https://www.gggmusic.com/thread-' + id + '.htm'
  }
})
