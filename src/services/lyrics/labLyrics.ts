import { phrase, timeline, type Piece } from './importTimeline'
import type { Line } from '../../core/lyrics'

// 只接受三列单层标签，不把全上下文 HTS 特征、路径或脚本当作唱词。
// HTK 采用每秒一千万刻度；秒制允许小数。中途不能切换单位。
export function labLyrics(raw: string) {
  const rows = raw.split('\n').filter((s) => s.trim())
  if (!rows.length || rows.length > 50000) throw Error('Invalid label count')
  const labels = rows.map((row) => {
    const m = /^\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(.+?)\s*$/u.exec(row)
    if (!m || m[3].length > 4096 || /\/[A-Z]:|[\u0000-\u0008]/.test(m[3])) throw Error('Invalid label')
    return { start: m[1], end: m[2], text: m[3] }
  })
  const ticks = labels.some((l) => Number(l.end) > 604800)
  function ms(s: string) {
    if (ticks && (s.includes('.') || !Number.isSafeInteger(Number(s)))) throw Error('Mixed label units')
    const t = Math.round(ticks ? Number(s) / 10000 : Number(s) * 1000)
    if (!Number.isSafeInteger(t) || t > 604800000) throw Error('Invalid label clock')
    return t
  }
  const lines: Line[] = []
  let parts: Piece[] = [],
    last = 0
  const flush = () => {
    if (parts.length) lines.push(phrase(parts))
    parts = []
  }
  for (const label of labels) {
    const start = ms(label.start),
      end = ms(label.end)
    if (start < last || end <= start) throw Error('Invalid label interval')
    const pause = /^(?:sil[BE]?|pau|sp|<sil>|<eps>)$/i.test(label.text)
    if (pause || start - last >= 750 || parts.length >= 128) flush()
    last = end
    if (pause) continue
    // 原始音素保留空格，假名等连续书写的文字保持相连；不从音素猜测汉字。
    const space =
      parts.length && /\p{Script=Latin}$/u.test(parts.at(-1)!.text) && /^\p{Script=Latin}/u.test(label.text)
        ? ' '
        : ''
    parts.push({ start, end, text: space + label.text })
  }
  flush()
  return timeline(lines)
}
