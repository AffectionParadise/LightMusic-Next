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
    return 'https://www.hifiti.net/music/' + id
  }
} satisfies SourceAdapter
