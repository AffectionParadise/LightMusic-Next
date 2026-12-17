import { request } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { field } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'

export async function lyrics(t: Local, signal: AbortSignal) {
  if (/^\d{1,24}$/.test(String(t.remote?.id))) {
    const result = await request(
      'https://beta-luna.douyin.com/luna/h5/seo_track?track_id=' + t.remote?.id + '&device_platform=web',
      signal
    )
    const text = field(result, 'lyric', 'content'),
      sub = field(result, 'lyric', 'translations', 'cn')
    if (typeof text === 'string' && text.length <= 4000000)
      return sourceLyrics(text, undefined, typeof sub === 'string' ? sub : undefined)
    return
  }
}
