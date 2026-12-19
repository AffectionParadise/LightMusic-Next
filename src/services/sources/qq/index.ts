import { sectionFields } from '../../catalogue/songSections'
import { obj } from '../../media/remote'
import { qqRequest } from '../../catalogue/catalogue'
import { hints } from './hints'
import { browse, albumFields } from './browse'
import { search, decode } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  async songSections(track, signal) {
    const id = String(track.remote?.id || '')
    if (!/^[a-z0-9_-]{1,120}$/i.test(id)) return []
    const data = await qqRequest(
      'music.pf_song_detail_svr',
      'get_song_detail_yqq',
      { song_mid: id },
      signal
    )
    const row = obj(data.track_info)
    return row.mid === id ? sectionFields('QQ', row, track.duration) : []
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
