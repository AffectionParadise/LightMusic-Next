import { playbackTarget } from '../forumPlayback'
import { browse } from './browse'
import { search } from './search'
import { forumAdapter } from '../forumLyrics'

export default forumAdapter({
  search,
  playbackTarget,
  browse,
  page(_t, id) {
    return 'https://www.hifiti.net/music/' + id
  }
})
