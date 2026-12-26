import type { SourceAdapter, SourceFactory } from './contract'
import { forum, playerTrack } from '../catalogue/forum'
import { sourceLyrics } from '../lyrics/sourceLyrics'

export function forumAdapter(base: SourceAdapter): SourceFactory {
  return (lookup) => ({
    ...base,
    lyricTimeout: 10000,
    async songSections(t, signal) {
      // A direct upload may be a different edit from the embedded recording.
      const info = await forum(t, signal)
      const inner = !info.direct && playerTrack(t, info)
      if (!inner || (inner.source !== 'KW' && inner.source !== 'NC')) return []
      return lookup(inner.source)?.songSections?.(inner, signal) ?? []
    },
    async lyrics(t, signal) {
      const info = await forum(t, signal)
      const inner = playerTrack(t, info)
      if (inner) {
        const result = await lookup(inner.source)
          ?.lyrics?.(inner, signal)
          .catch(() => undefined)
        signal.throwIfAborted()
        if (result?.lyric) return result
      }
      return info.lyrics ? sourceLyrics(info.lyrics) : undefined
    }
  })
}
