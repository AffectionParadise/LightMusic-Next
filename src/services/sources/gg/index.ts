import { playbackTarget } from '../forumPlayback'
import { browse } from './browse'
import { search } from './search'
import { forumLyrics as lyrics, forumSections as songSections } from '../forumLyrics'
import type { SourceAdapter } from '../contract'

export default {
  search,
  lyrics,
  songSections,
  lyricTimeout: 10000,
  playbackTarget,
  browse,
  page(_t, id) {
    return 'https://www.gggmusic.com/thread-' + id + '.htm'
  }
} satisfies SourceAdapter
