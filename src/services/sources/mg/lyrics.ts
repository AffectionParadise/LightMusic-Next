import { mediaHost, validatedUrl } from '../../media/mediaPolicy'
import { miguInfo } from '../../catalogue/miguInfo'
import { type Local } from '../../../shared/model'
import { body } from '../../media/remote'
import { textQuality } from '../../../core/lyricText'
import { sourceLyrics, type SourceLyrics } from '../../lyrics/sourceLyrics'

export async function lyrics(t: Local, signal: AbortSignal) {
  const id = String(t.remote?.id)
  if (t.video || !/^[a-z0-9_-]{1,120}$/i.test(id)) return
  const info = await miguInfo(id, signal)
  let fallback: SourceLyrics | undefined
  if (info.mrcUrl) {
    try {
      const url = new URL(validatedUrl(info.mrcUrl))
      if (mediaHost('MG', url)) {
        const raw = await body(url.href, AbortSignal.any([signal, AbortSignal.timeout(2800)]))
        const result = await sourceLyrics(
          raw,
          /^\s*[a-f0-9]+\s*$/i.test(raw) || /^\[\d+,\d+\]/m.test(raw) ? 'mrc' : undefined
        )
        if (textQuality(result.lyric) >= 2) return result
        fallback = result
      }
    } catch {
      signal.throwIfAborted()
    }
  }
  if (!info.lrcUrl) return fallback
  try {
    const u = new URL(validatedUrl(info.lrcUrl))
    if (!mediaHost('MG', u)) return fallback
    const lyric = (await body(u.href, signal)).replace(/^\s*@migu music@\s*/i, '').trim()
    signal.throwIfAborted()
    return await sourceLyrics(lyric)
  } catch {
    signal.throwIfAborted()
    return fallback
  }
}
