import { request } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { obj, responseBytes } from '../../media/remote'
import { audioInfo } from './details'
import { optional } from './common'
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
      !/^(?:https?:)?\/\//i.test(value.trim()) &&
      !/^\s*</.test(value)
    )
      return sourceLyrics(value)
    return optional(signal, async (s) => {
      const info = await audioInfo(String(t.remote?.id), s)
      if (Number(info.limit) || Number(info.is_paid) || Number(info.is_pay)) return
      const url =
        typeof info.lyric === 'string' ? URL.parse(info.lyric.replace(/^(?:http:)?\/\//, 'https://')) : null
      if (
        !url ||
        url.protocol !== 'https:' ||
        !/^i\d+\.hdslb\.com$/.test(url.hostname) ||
        url.port ||
        url.username ||
        url.password ||
        !/^\/bfs\/music\/[a-zA-Z0-9_-]+\.lrc$/i.test(url.pathname)
      )
        return
      const res = await fetch(url, { signal: s, redirect: 'error', credentials: 'omit' })
      const text = (await responseBytes(res, 4000000)).toString('utf8')
      if (/^\s*[<{]/.test(text)) return
      return sourceLyrics(text)
    })
  }
}
