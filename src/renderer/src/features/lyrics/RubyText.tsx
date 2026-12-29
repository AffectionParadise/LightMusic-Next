import type { ReactNode } from 'react'
import { wordProgress, type Line, type Furigana } from '../../../../core/lyrics'

// 注音可以跨主词或长音字形。按切片的绝对位置裁剪，重复音节也使用各自的播放时间。
function reading(span: Furigana, note: string, from: number, time?: number) {
  const { words } = span
  if (time === undefined || !words?.length || words.map(w => w.text).join('') !== span.reading) return note
  let pos = 0
  return words.map((w, i) => {
    const start = pos
    pos += w.text.length
    if (pos <= from || start >= from + note.length) return null
    const visible = w.text.slice(Math.max(0, from - start), from + note.length - start)
    return <span className="lyric-reading-piece" key={i}
      style={{ opacity: 0.46 + 0.54 * wordProgress(words, i, time) }}>{visible}</span>
  })
}

// 逐词时间或长音可能截断复合词。按相同边界划分读音，保留假名与小写ゃゅょ的组合。
export function rubyText(line: Line, text = line.text, offset = 0, time?: number) {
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
    let note = span.reading, from = 0
    if (start !== span.start || end !== span.end) {
      const units = note.match(/.[ぁぃぅぇぉゃゅょゎ]*/gu) ?? []
      const cut = (index: number) =>
        Math.round((units.length * (index - span.start)) / (span.end - span.start))
      from = units.slice(0, cut(start)).join('').length
      note = units.slice(cut(start), cut(end)).join('')
    }
    if (!note) continue
    if (cursor < start) children.push(line.text.slice(cursor, start))
    const size = Math.min(0.4, (Array.from(base).length * 1.16) / note.length)
    children.push(
      <ruby className="lyric-ruby" lang="ja" key={start}>
        {base}
        <rt aria-hidden="true" style={{ fontSize: size + 'em' }}>
          {reading(span, note, from, time)}
        </rt>
      </ruby>
    )
    cursor = end
  }
  if (!children.length) return text
  if (cursor < limit) children.push(line.text.slice(cursor, limit))
  return children
}
