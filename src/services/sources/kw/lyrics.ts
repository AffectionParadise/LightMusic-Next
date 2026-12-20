import { request } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { field, obj, rowsOf, bodyBytes } from '../../media/remote'
import { textQuality } from '../../../core/lyricText'
import { sourceLyrics } from '../../lyrics/sourceLyrics'

export async function lyrics(t: Local, signal: AbortSignal) {
  if (/^\d+$/.test(String(t.remote?.id))) {
    const timed = await bodyBytes(
      'https://mlyric.kuwo.cn/mobi.s?f=web&type=lyric&lrcx=1&rid=' + t.remote?.id + '&encode=utf8',
      AbortSignal.any([signal, AbortSignal.timeout(2600)])
    )
      .then((bytes) => sourceLyrics(bytes))
      .catch(() => undefined)
    if (timed && textQuality(timed.lyric) >= 2) return timed
    signal?.throwIfAborted()
    const data = await request(
      'https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=' + t.remote?.id,
      signal
    ).catch((error) => {
      signal.throwIfAborted()
      if (!timed) throw error
    })
    signal.throwIfAborted()
    const lines = rowsOf(field(data, 'data', 'lrclist') || obj(data).lrclist)
    if (lines.length)
      return sourceLyrics(
        JSON.stringify({ lrclist: lines.map(({ time, lineLyric }) => ({ time, lineLyric })) }),
        'json'
      ).catch(() => timed)
    return timed
  }
}
