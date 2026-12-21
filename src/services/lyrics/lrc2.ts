import type { Line } from '../../core/lyrics'
import { clock, phrase, timeline, type Piece } from './importTimeline'

// The draft uses opening and closing *timestamps*, sometimes different,
// and allows unpaired section markers. It is not a well-formed XML document.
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
  // A closing timestamp can follow a break or the meaning of a whole stanza.
  // Do not follow links or render the annotation as a line.
  for (const physical of raw.split('\n')) {
    for (const source of physical.split(/<br\s*\/?>\s*(?=<\d+:)/i)) {
      if (!/<\d+:/.test(source)) continue
      // A simple inline gloss can be followed by more lyrics. A stanza
      // annotation after <br> may contain nested markup and span lines.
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
        // A few published closing stamps precede the opening stamp.
        // Leave only that end unknown and keep the valid onset.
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
