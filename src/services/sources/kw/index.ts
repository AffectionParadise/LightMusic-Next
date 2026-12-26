import { sectionFields } from '../../catalogue/songSections'
import { musicInfo } from '../../catalogue/kuwo'
import { playlistInfo } from './collections'
import { clearArtistPages } from './artist'
import { hints } from './hints'
import { browse } from './browse'
import { search, decode } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'
import { recommendation } from './recommendation'
import { account } from './account'

export default {
  account,
  recommendation,
  clearCatalogue: clearArtistPages,
  async songSections(track, signal) {
    const id = String(track.remote?.id || '')
    if (!/^[1-9]\d{0,22}$/.test(id)) return []
    const row = await musicInfo(id, signal, true).catch(() => undefined)
    signal.throwIfAborted()
    if (
      !row ||
      (track.duration && Number(row.duration) > 0 && Math.abs(Number(row.duration) - track.duration) > 3)
    )
      return []
    return sectionFields('KW', row, track.duration)
  },
  playlistInfo,
  hints,
  search,
  decode,
  lyrics,
  media,
  browse,
  page(_t, id) {
    return 'https://www.kuwo.cn/play_detail/' + id
  }
} satisfies SourceAdapter
