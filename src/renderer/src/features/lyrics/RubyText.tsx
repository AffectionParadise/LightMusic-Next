import type { ReactNode } from 'react'
import type { Line } from '../../../../core/lyrics'

// 逐词时间或长音可能截断复合词。按相同边界划分读音，保留假名与小写ゃゅょ的组合。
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
