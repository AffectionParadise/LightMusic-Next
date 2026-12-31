import { timedPart, type Furigana } from '../../core/lyrics'
import type { Cue } from './structuredLyrics'

// Aegisub 的卡拉 OK 片段以竖线引入注音，独立的 # 延续前一个主音节。
// 保留每次高亮的绝对起止时间，排版提示 ! 和 < 不属于实际读音。
export function karaokeRuby(row: Cue) {
  if (!Number.isFinite(row.start) || !/[#|]/.test(row.text) || !/<\d+,\d+>/.test(row.text)) return
  const parts = timedPart(row.start, row.end, row.text).words
  const notes: Furigana[] = []
  const result: { offset: number; end: number; text: string; position: number; note?: Furigana }[] = []
  let length = 0
  let changed = false
  for (const part of parts) {
    const furi = /^([^|]+)\|[!<]?([\p{Script=Hiragana}\p{Script=Katakana}\p{M}ーゝゞ]+)$/u.exec(part.text)
    const text = furi?.[1] ?? part.text
    const end = Math.round(part.endTime * 1000) - row.start
    let base = result.at(-1)
    if (text === '#' && base) {
      base.end = Math.max(base.end, end)
      changed = true
    } else {
      base = { offset: Math.round(part.startTime * 1000) - row.start, end, text, position: length }
      result.push(base)
      length += text.length
    }
    if (!furi) continue
    changed = true
    if (!base.note) {
      base.note = { start: base.position, end: base.position + base.text.length, reading: '', words: [] }
      notes.push(base.note)
    }
    base.note.reading += furi[2]
    base.note.words!.push({ text: furi[2], startTime: part.startTime, endTime: part.endTime })
  }
  if (!changed) return
  row.text = result.map((p) => '<' + p.offset + ',' + (p.end - p.offset) + '>' + p.text).join('')
  if (notes.length) return notes
}
