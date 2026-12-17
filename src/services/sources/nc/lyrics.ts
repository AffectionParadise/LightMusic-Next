import { request } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { sourceLyrics } from '../../lyrics/sourceLyrics'
import { z } from 'zod'

export async function lyrics(t: Local, signal: AbortSignal) {
  if (!/^\d+$/.test(String(t.remote?.id))) return
  const prop = z.object({ lyric: z.string().nullish() }).nullish()
  const r = z
    .object({ lrc: prop, yrc: prop, tlyric: prop, ytlrc: prop, romalrc: prop, yromalrc: prop })
    .parse(
      await request(
        'https://music.163.com/api/song/lyric/v1?lv=-1&tv=-1&yv=-1&ytv=-1&yrv=-1&rv=-1&id=' + t.remote?.id,
        signal
      )
    )
  const timed = r.yrc?.lyric
  const word = timed && /^\[\d+,\d+\].*\(\d+,\d+,\d+\)/m.test(timed)
  const plain = r.lrc?.lyric
  const line = (value: string) =>
    sourceLyrics(value, undefined, r.tlyric?.lyric || undefined, r.romalrc?.lyric || undefined)
  if (!word && plain?.trim()) return line(plain)
  if (!timed?.trim()) return
  const result = sourceLyrics(
    timed,
    /^\[\d+,\d+\]/m.test(timed) ? 'yrc' : undefined,
    r.ytlrc?.lyric || r.tlyric?.lyric || undefined,
    r.yromalrc?.lyric || r.romalrc?.lyric || undefined
  )
  return plain?.trim() ? result.catch(() => line(plain)) : result
}
