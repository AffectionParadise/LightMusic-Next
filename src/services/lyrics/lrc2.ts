import type { Line } from '../../core/lyrics'
import { clock, phrase, timeline, type Piece } from './importTimeline'

// 草案的起止时间戳可以不同，且允许未配对的段落标记，无法按规范 XML 解析。
const marker = /<(\/?)((?:\d+:)?\d+:\d{2}(?:[.,]\d{1,3})?)>/g
const decode = (s: string) =>
  s
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&')

export function lrc2(raw: string) {
  if (raw.includes('\0')) throw Error('Invalid LRCv2 text')
  const lines: Line[] = []
  let total = 0
  // 结束时间戳可能跟在换行或整节释义之后，忽略链接且不将注释渲染为唱词。
  for (const physical of raw.split('\n')) {
    for (const source of physical.split(/<br\s*\/?>\s*(?=<\d+:)/i)) {
      if (!/<\d+:/.test(source)) continue
      // 短行内释义后可能还有歌词，<br> 后的整节注解可含嵌套标记并跨行。
      const clean = source.replace(/<\/m:[^<>]*>/gi, '')
      const annotations = clean.search(/<\/m:/i)
      let row =
        annotations < 0 ? clean : clean.slice(0, annotations) + (clean.match(/<\/[\d:.,]+>\s*$/)?.[0] ?? '')
      const singer = row.match(/<s:([^<>\n]+)>/i)?.[1]?.trim()
      const translations: string[] = [],
        phonetics: string[] = []
      row = row
        .replace(/<tp:[^<>]*>([^<>]*)<\/tp>/gi, (_, v) => {
          phonetics.push(v)
          return ''
        })
        .replace(/<\/t:([^<>]*)>/gi, (_, v) => {
          translations.push(v)
          return ''
        })
        .replace(/<\/?(?:s|c|m|ch|t|br)(?::[^<>\n]*|\s*)\/?>/gi, '')
        .trim()
      const tags = [...row.matchAll(marker)]
      if (!tags.length || tags[0][1]) continue
      if ((total += tags.length) > 200000) throw Error('Too many LRCv2 tags')
      const parts: Piece[] = []
      let explicit = false
      for (const [i, tag] of tags.entries()) {
        if (tag[1]) continue
        const start = clock(tag[2]),
          next = tags[i + 1]
        const text = decode(row.slice(tag.index + tag[0].length, next?.index))
        if (!text.trim()) continue
        const end = next ? clock(next[2]) : NaN
        // 少数已发布歌词的结束时间早于起点，仅将该终点视为未知，保留有效起点。
        if (next?.[1] && end > start) explicit = true
        parts.push({ start, end: end > start ? end : undefined, text })
      }
      if (!parts.length) continue
      const first = parts[0],
        last = parts.at(-1)!
      first.text = first.text.trimStart()
      last.text = last.text.trimEnd()
      const wordTimed = parts.length > 1 || (explicit && !/\s/u.test(first.text))
      const line = wordTimed ? phrase(parts) : phrase([], first.start, last.end, first.text)
      if (singer) line.agent = decode(singer)
      if (translations.length) line.sub = decode(translations.join(' '))
      if (phonetics.length) line.roman = decode(phonetics.join(' '))
      lines.push(line)
    }
  }
  return timeline(lines)
}
