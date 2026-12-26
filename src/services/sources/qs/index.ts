import { sectionFields } from '../../catalogue/songSections'
import { hints } from './hints'
import { browse } from './browse'
import { search, searchCandidates, decode, enrich, trackDetail, clearCatalogue } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'
import { account } from './account'

export default {
  account,
  clearCatalogue,
  async songSections(track, signal) {
    const id = String(track.remote?.id || '')
    if (!/^[1-9]\d{0,23}$/.test(id)) return []
    const row = await trackDetail(id, signal)
    return row ? sectionFields('QS', row, track.duration) : []
  },
  hints,
  search,
  searchCandidates,
  decode,
  enrich,
  lyrics,
  media,
  browse,
  page(_t, id) {
    return 'https://www.qishui.com/share/track?track_id=' + id
  }
} satisfies SourceAdapter
