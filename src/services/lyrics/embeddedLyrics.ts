import type { ILyricsTag, IAudioMetadata } from 'music-metadata'
import { legacyTags } from './legacyTags'
import { textQuality } from '../../core/lyricText'
import { stamp } from '../../core/neteaseLyrics'

// ID3 stores either milliseconds or MPEG frame numbers. With an unknown
// frame clock, keep the text without inventing timestamps.
export function embeddedLyrics(
  tags: ILyricsTag[] = [],
  sampleRate?: number,
  codec?: string,
  native: string[] = []
) {
  let best: string | undefined,
    quality = 0
  function offer(value: string | undefined) {
    const text = value?.slice(0, 1000000).trim()
    if (!text) return
    const score = /^\[\d+,\d+\].*?(?:<\d+[,:]|\(\d+,)/m.test(text)
      ? 3
      : /<(?:tt:)?tt[\s>]/i.test(text)
        ? /\bbegin\s*=\s*["']\d/.test(text)
          ? 2
          : 1
        : textQuality(text)
    if (score > quality) {
      best = text
      quality = score
    }
  }
  // Native LRC may contain an offset discarded by common.lyrics.
  for (const text of native) offer(text)
  for (const tag of tags) {
    const frames =
      sampleRate && /layer 3|layer iii|mp3/i.test(codec ?? '')
        ? ((sampleRate >= 32000 ? 1152 : 576) * 1000) / sampleRate
        : 0
    const factor = tag.timeStampFormat === 1 ? frames : tag.timeStampFormat === 2 ? 1 : 0
    if (tag.syncText?.length) {
      const rows = tag.syncText.slice(0, 50000)
      const timed =
        factor &&
        rows.every(
          (r) =>
            r.timestamp != null &&
            r.timestamp >= 0 &&
            Number.isSafeInteger(Math.round(r.timestamp * factor))
        )
      const breaks = rows.some((r) => /[\r\n]/.test(r.text))
      const compact =
        timed &&
        !breaks &&
        rows.length > 1 &&
        rows.every((r) => [...r.text].length <= 3) &&
        rows.some((r, i) => i > 0 && (r.timestamp! - rows[i - 1].timestamp!) * factor <= 500)
      const syllables = compact || breaks || rows.some((r) => /^\s|\s$/.test(r.text))
      let lyric = '',
        origin = -1
      for (const [i, row] of rows.entries()) {
        if (lyric.length > 1000000) break
        const text = row.text.replace(/[\r\n]+/g, '')
        const time = Math.round((row.timestamp ?? 0) * factor)
        if (
          i === 0 ||
          !syllables ||
          (compact && time - Math.round(rows[i - 1].timestamp! * factor) > 1500) ||
          /^[\r\n]/.test(row.text) ||
          /[\r\n]$/.test(rows[i - 1].text)
        ) {
          origin = time
          lyric += '\n' + (timed ? stamp(time) : '')
        }
        if (timed && syllables && text) {
          const end = rows[i + 1]?.timestamp
          lyric +=
            '<' + (time - origin) + ',' + (end ? Math.max(0, Math.round(end * factor) - time) : 0) + '>'
        }
        lyric += text
      }
      offer(lyric)
    }
    offer(tag.text)
  }
  return best
}

export async function fileLyrics(file: string, metadata: IAudioMetadata) {
  const { common, format, native } = metadata
  const raw: string[] = []
  for (const tags of Object.values(native))
    for (const { id, value } of tags) {
      if (
        !/^(?:(?:TXXX|----:com\.apple\.iTunes|WM)[:/])?(?:(?:UN)?SYNC(?:ED|HRONI[ZS]ED)?LYRICS|LYRICS|ULT|USLT|©lyr)(?:[-_:][\w-]{2,16})?$/i.test(
          id
        )
      )
        continue
      const text =
        typeof value === 'string'
          ? value
          : value && typeof value === 'object' && 'text' in value
            ? value.text
            : undefined
      if (typeof text === 'string') raw.push(text)
    }
  const extra = /\.mp[23]$/i.test(file) ? await legacyTags(file).catch(() => undefined) : undefined
  if (extra?.text) raw.push(extra.text)
  const tags = [...(common.lyrics ?? []), ...(extra?.sync ?? [])]
  return embeddedLyrics(tags, format.sampleRate, format.codec, raw)
}
