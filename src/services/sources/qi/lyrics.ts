import { qiDirectory } from '../../catalogue/qiDirectory'
import { type Local } from '../../../shared/model'
import { body, rowsOf } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'

export async function lyrics(t: Local, signal: AbortSignal) {
  if (/^[a-z0-9_-]{1,120}$/i.test(String(t.remote?.id))) {
    const sig = signal,
      TSID = String(t.remote?.id)
    const response = await qiDirectory('song/info', { TSID }, sig)
    const entry = rowsOf(response.data).find((row) => String(row.TSID) === TSID)
    if (!entry || typeof entry.lyric !== 'string') return
    const url = URL.parse(entry.lyric)
    if (
      !url ||
      url.hostname !== 'static-qianqian.taihe.com' ||
      url.username ||
      url.password ||
      url.port ||
      !/^https?:$/.test(url.protocol)
    )
      return
    url.protocol = 'https:'
    const lyric = (await body(url.href, sig)).trim()
    if (lyric.length <= 4000000 && !/^\s*[<{]/.test(lyric) && /\[\d{1,3}:\d\d/.test(lyric))
      return sourceLyrics(lyric)
    return
  }
}
