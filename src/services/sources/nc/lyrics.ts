import { budget, canRetry } from '../../integrations/neteaseRead'
import { obj } from '../../media/remote'
import { voice } from './voice'
import { request } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { sourceLyrics } from '../../lyrics/sourceLyrics'
import { z } from 'zod'

export async function lyrics(t: Local, signal: AbortSignal) {
  if (!/^\d+$/.test(String(t.remote?.id))) return
  if (t.remote?.programId) return voice(String(t.remote.programId), t.duration, signal)
  const read = async (path: string, task: AbortSignal) => {
    const data = obj(
      await request('https://music.163.com/api/song/lyric' + path + '&id=' + t.remote?.id, task)
    )
    signal.throwIfAborted()
    if (data.code != null && data.code !== 200) throw Error('schema ' + data.code)
    if (data.nolyric || data.uncollected) return
    const prop = z.object({ lyric: z.string().nullish() }).nullish()
    const parsed = z
      .object({ lrc: prop, yrc: prop, tlyric: prop, ytlrc: prop, romalrc: prop, yromalrc: prop })
      .safeParse(data)
    if (!parsed.success || (!('lrc' in data) && !('yrc' in data))) throw Error('schema')
    return parsed.data
  }
  const r = await read('/v1?lv=-1&tv=-1&yv=-1&ytv=-1&yrv=-1&rv=-1', budget(signal, 3500)).catch((error) => {
    if (!canRetry(error, signal)) throw error
    return read('?lv=-1&tv=-1&rv=-1', signal)
  })
  if (!r) return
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
