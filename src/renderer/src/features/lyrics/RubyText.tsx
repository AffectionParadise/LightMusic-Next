import type { ReactNode } from 'react'
import type { Line } from '../../../../core/lyrics'

// Timed words and sustained glyphs can cut through a compound. Partition the
// reading at the same boundaries without splitting a kana from a small ゃゅょ.
export function rubyText(line: Line, text = line.text, offset = 0) {
  if (!line.furigana?.length || !line.text.startsWith(text, offset)) return text
  const children: ReactNode[] = []
  let cursor = offset
  const limit = offset + text.length
  for (const span of line.furigana) {
    if (span.start >= limit) break
    if (span.end <= cursor) continue
    const start = Math.max(span.start, cursor)
    const end = Math.min(span.end, limit)
    const base = line.text.slice(start, end)
    let note = span.reading
    if (start !== span.start || end !== span.end) {
      const units = note.match(/.[ぁぃぅぇぉゃゅょゎ]*/gu) ?? []
      const cut = (index: number) =>
        Math.round((units.length * (index - span.start)) / (span.end - span.start))
      note = units.slice(cut(start), cut(end)).join('')
    }
    if (!note) continue
    if (cursor < start) children.push(line.text.slice(cursor, start))
    const size = Math.min(0.4, (Array.from(base).length * 1.16) / note.length)
    children.push(
      <ruby className="lyric-ruby" lang="ja" key={start}>
        {base}
        <rt aria-hidden="true" style={{ fontSize: size + 'em' }}>
          {note}
        </rt>
      </ruby>
    )
    cursor = end
  }
  if (!children.length) return text
  if (cursor < limit) children.push(line.text.slice(cursor, limit))
  return children
}
