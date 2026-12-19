import { sectionFields } from '../../catalogue/songSections'
import { obj } from '../../media/remote'
import { request } from '../../search/sourceSearch'
import { hints } from './hints'
import { browse } from './browse'
import { search, decode } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  async songSections(track, signal) {
    const id = String(track.remote?.id || '')
    if (!/^[1-9]\d{0,22}$/.test(id)) return []
    const data = obj(
      await request('https://wapi.kuwo.cn/api/www/music/musicInfo?mid=' + id + '&httpsStatus=1', signal)
    )
    const row = obj(data.data)
    if (String(row.rid ?? row.musicrid).replace(/^MUSIC_/, '') !== id) return []
    return sectionFields('KW', row, track.duration)
  },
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
