import { sourceAdapter } from './registry'
import { type Local } from '../../shared/model'
import { forum, playerTrack } from '../catalogue/forum'
import { sourceLyrics } from '../lyrics/sourceLyrics'

// The embedded player identifies a recording. A direct upload may be a
// different edit, so never infer its sections from the post or a title match.
export async function forumSections(t: Local, signal: AbortSignal) {
  const info = await forum(t, signal)
  const inner = !info.direct && playerTrack(t, info)
  if (!inner || (inner.source !== 'KW' && inner.source !== 'NC')) return []
  return sourceAdapter(inner.source)?.songSections?.(inner, signal) ?? []
}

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
