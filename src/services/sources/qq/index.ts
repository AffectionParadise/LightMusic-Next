import { sectionFields } from '../../catalogue/songSections'
import { enrich, qqDetail } from '../../catalogue/qqTracks'
import { hints } from './hints'
import { browse, albumFields } from './browse'
import { search, decode } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'
import { account } from './account'

export default {
  account,
  directBrowse: ['programSearch'],
  enrich,
  async songSections(track, signal) {
    const id = String(track.remote?.id || track.remote?.songId || '')
    if (!/^[a-z0-9_-]{1,120}$/i.test(id)) return []
    const { track: row } = await qqDetail(id, signal, track.remote?.songId)
    return row.mid === id || String(row.id) === id ? sectionFields('QQ', row, track.duration) : []
  },
  hints,
  albumFields,
  search,
  decode,
  lyrics,
  media,
  browse,
  page(t, id) {
    return 'https://y.qq.com/n/ryqq/' + (t.video ? 'mv' : 'songDetail') + '/' + id
  }
} satisfies SourceAdapter
