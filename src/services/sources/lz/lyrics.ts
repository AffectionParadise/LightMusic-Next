import { type Local } from '../../../shared/model'
import { field, rowsOf } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'
import { get } from '../../catalogue/catalogue'
import { lizhiLyrics } from '../../lyrics/lyricFormats'

export async function lyrics(t: Local, signal: AbortSignal) {
  const id = String(t.remote?.id)
  if (t.video || !/^[a-z0-9_-]{1,120}$/i.test(id)) return
  if (/^\d+$/.test(id)) {
    const data = await get(
      'https://www.lizhinb.com/api/v1/music/lyrics/' + id + '?quality=standard',
      signal
    )
    const lines = rowsOf(data.lines ?? field(data, 'data', 'lines')).map(({ time, text }) => ({
      time,
      text
    }))
    if (lines.length && lizhiLyrics({ lines })) return sourceLyrics(JSON.stringify({ lines }), 'json')
    const lyric = lizhiLyrics(data)
    if (lyric) return sourceLyrics(lyric)
  }
}
