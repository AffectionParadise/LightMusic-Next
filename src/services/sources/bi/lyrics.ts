import { request } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { obj } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'

export async function lyrics(t: Local, signal: AbortSignal) {
  if (/^\d{1,23}$/.test(String(t.remote?.id))) {
    const r = obj(
      await request(
        'https://www.bilibili.com/audio/music-service-c/web/song/lyric?sid=' + t.remote?.id,
        signal
      )
    )
    if (r.code != null && Number(r.code) !== 0) return
    const value = r.data
    if (
      typeof value === 'string' &&
      value.trim() &&
      value.length <= 4000000 &&
      !/^https?:\/\//i.test(value.trim())
    )
      return sourceLyrics(value)
    return
  }
}
