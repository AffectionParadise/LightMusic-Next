import { sourceAdapter } from './registry'
import { type Local } from '../../shared/model'
import { forum, playerTrack } from '../catalogue/forum'
import { sourceLyrics } from '../lyrics/sourceLyrics'

export async function forumLyrics(t: Local, sig: AbortSignal) {
  const info = await forum(t, sig)
  const inner = playerTrack(t, info)
  if (inner) {
    const result = await sourceAdapter(inner.source)
      ?.lyrics?.(inner, sig)
      .catch(() => undefined)
    sig.throwIfAborted()
    if (result?.lyric) return result
  }
  return info.lyrics ? sourceLyrics(info.lyrics) : undefined
}
