import { mediaHost, validatedUrl } from '../../media/mediaPolicy'
import { miguInfo } from '../../catalogue/miguInfo'
import { type Local } from '../../../shared/model'
import { body } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'

export async function lyrics(t: Local, signal: AbortSignal) {
  const id = String(t.remote?.id)
  if (t.video || !/^[a-z0-9_-]{1,120}$/i.test(id)) return
  const info = await miguInfo(id, signal)
  if (info.mrcUrl) {
    try {
      const url = new URL(validatedUrl(info.mrcUrl))
      if (mediaHost('MG', url)) {
        const raw = await body(url.href, AbortSignal.any([signal, AbortSignal.timeout(2800)]))
        const result = await sourceLyrics(
          raw,
          /^\s*[a-f0-9]+\s*$/i.test(raw) || /^\[\d+,\d+\]/m.test(raw) ? 'mrc' : undefined
        )
        if (/\[\d+:\d+/.test(result.lyric)) return result
      }
    } catch {
      signal.throwIfAborted()
    }
  }
  if (!info.lrcUrl) return
  const u = new URL(validatedUrl(info.lrcUrl))
  if (!mediaHost('MG', u)) return
  const lyric = await body(u.href, signal)
  if (/\[\d+:\d+/.test(lyric)) return sourceLyrics(lyric)
  // Some lrcUrl files are provider-labelled text with no clock at all.
  // Preserve their lines without inventing word or line timings.
  const stamp = /^\s*@migu music@\s*/i
  if (stamp.test(lyric)) {
    const text = lyric.replace(stamp, '').trim()
    if (text && !text.includes('\0') && text.includes('\n')) return sourceLyrics(text, 'txt')
  }
}
