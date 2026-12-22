import { account } from './account'
import { sectionFields } from '../../catalogue/songSections'
import { obj, rowsOf } from '../../media/remote'
import { request } from '../../search/sourceSearch'
import { hints } from './hints'
import { browse } from './browse'
import { enrich } from './records'
import { search, decode } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  account,
  async songSections(track, signal) {
    const hash = String(track.remote?.hash || '').toUpperCase()
    if (!/^[A-F0-9]{32}$/.test(hash)) return []
    const data = obj(
      await request(
        'https://expendablekmrcdn.kugou.com/v1/audio_climax/audio?data=' +
          encodeURIComponent(JSON.stringify([{ hash }])),
        signal
      )
    )
    if (data.status !== 1) return []
    const climax = rowsOf(data.data).filter((row) => String(row.hash).toUpperCase() === hash)
    return sectionFields('KG', { climax }, track.duration)
  },
  hints,
  enrich,
  directBrowse: ['albumId', 'songVideosId', 'related'],
  search,
  decode,
  lyrics,
  media,
  browse,
  page(t, id) {
    return t.video
      ? 'https://www.kugou.com/mvweb/html/mv_' + id + '.html'
      : 'https://www.kugou.com/song/#hash=' +
          (/^[a-f0-9]{32}$/i.test(String(t.remote?.hash)) ? t.remote?.hash : id)
  }
} satisfies SourceAdapter
