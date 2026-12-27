import { textQuality } from '../../core/lyricText'
import { lrcTracks } from './lrcAttachments'
import type { LyricsData } from './lyricFormats'

// LX stores UTF-8 tracks in an LRC comment, sometimes after several copies of the
// same timeline. Only fall back to the visible text when both originals failed.
export function awlrcTracks(raw: string, normalize: (text: string) => string): LyricsData | undefined {
  const match = /\[awlrc:([^\][\r\n]*)\]/i.exec(raw)
  if (!match) return
  const tracks = new Map<string, string>()
  for (const field of match[1].split(',', 64)) {
    const pair = /^(lrc|tlrc|rlrc|awlrc):([a-z0-9+/]+={0,2})$/i.exec(field.trim())
    if (!pair) continue
    const bytes = Buffer.from(pair[2], 'base64')
    if (bytes.toString('base64').replace(/=+$/, '') !== pair[2].replace(/=+$/, '')) continue
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n').trim()
      if (!text || text.includes('\0') || !textQuality(text)) continue
      tracks.set(pair[1].toLowerCase(), normalize(text))
    } catch {
      // Malformed data in one language must not discard the other tracks.
    }
  }
  const words = tracks.get('awlrc')
  const original = tracks.get('lrc')
  const outer = (raw.slice(0, match.index) + raw.slice(match.index + match[0].length)).trim()
  const main = words && textQuality(words) === 3 ? words : original || outer || words
  if (!main) throw Error('Missing LX lyric track')
  const result = lrcTracks(main)
  result.translation = tracks.get('tlrc') ?? result.translation
  result.roman = tracks.get('rlrc') ?? result.roman
  result.sourceText = raw
  return result
}
