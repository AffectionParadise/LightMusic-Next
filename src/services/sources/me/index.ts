import { browse } from './browse'
import { search, decode, program } from './search'
import { link } from './playback'
import { lyrics } from './lyrics'
import type { SourceAdapter } from '../contract'

export default {
  directBrowse: ['userHotId'],
  search,
  program,
  decode,
  link,
  lyrics,
  browse,
  page(_t, id) {
    return 'https://www.missevan.com/sound/player?id=' + id
  }
} satisfies SourceAdapter
