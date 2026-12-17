import { program } from './podcast'
import { browse } from './browse'
import { search, decode } from './search'
import { link } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  directBrowse: ['userDescId', 'radioDescId'],
  search,
  program,
  decode,
  link,
  browse,
  page(_t, id) {
    return 'https://www.ximalaya.com/sound/' + id
  }
} satisfies SourceAdapter
