import type { ILyricsTag } from 'music-metadata'
import { stamp } from '../../core/neteaseLyrics'

// ID3 stores either milliseconds or MPEG frame numbers. With an unknown
// frame clock, keep the text without inventing timestamps.
export function embeddedLyrics(tags: ILyricsTag[] = [], sampleRate?: number, codec?: string) {
  let best: string | undefined,
    quality = 0
  function offer(value: string | undefined) {
    const text = value?.slice(0, 1000000).trim()
    if (!text || !text.replace(/^\[[^\]]+\]\s*$/gm, '').trim()) return
    const score = /^\[\d+[:,]\d+.*?(?:<\d+[,:]|\(\d+,)/m.test(text)
      ? 3
      : /^\[\d+[:,]\d+/m.test(text) || /<(?:tt:)?tt[\s>]/i.test(text)
        ? 2
        : 1
    if (score > quality) {
      best = text
      quality = score
    }
  }
  for (const tag of tags) {
    const frames =
      sampleRate && /layer 3|layer iii|mp3/i.test(codec ?? '')
        ? ((sampleRate >= 32000 ? 1152 : 576) * 1000) / sampleRate
        : 0
    const factor = tag.timeStampFormat === 1 ? frames : tag.timeStampFormat === 2 ? 1 : 0
    if (tag.syncText?.length) {
      const rows = tag.syncText.slice(0, 50000)
      const timed = factor && rows.every((r) => r.timestamp != null && Number.isFinite(r.timestamp))
      const breaks = rows.some((r) => /[\r\n]/.test(r.text))
      const syllables = breaks || rows.some((r) => /^\s|\s$/.test(r.text))
      let lyric = '',
        origin = -1
      for (const [i, row] of rows.entries()) {
        if (lyric.length > 1000000) break
        const text = row.text.replace(/[\r\n]+/g, '')
        const time = Math.round((row.timestamp ?? 0) * factor)
        if (i === 0 || !syllables || /^[\r\n]/.test(row.text) || /[\r\n]$/.test(rows[i - 1].text)) {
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
