import type { Line } from './lyrics'

// QRC 在同一头部保存字数和读音，署名也占条目。计数按 Unicode 字符，布局按 UTF-16。
export function attachQrcKana(raw: string, lines: Line[], offsetMs = 0) {
  const header = raw.match(/^\[kana:([^\]\r\n]+)\]/im)?.[1]
  if (!header || header.length > 500000) return
  const tokens = [...header.matchAll(/(\d{1,2})((?:[ぁ-ゖァ-ヺーゝゞ]|\(\d+,\d+\))+)/gu)]
  if (!tokens.length) return
  const chars = lines.flatMap((line) =>
    [...line.text.matchAll(/[\p{Script=Han}々]/gu)].map((m) => ({
      line,
      start: m.index,
      end: m.index + m[0].length
    }))
  )
  // 标签损坏时避免后续整曲错位一项。
  if (tokens.reduce((n, t) => n + Number(t[1]), 0) !== chars.length) return
  let cursor = 0
  const timed = new Set<Line>()
  for (const [, count, source] of tokens) {
    const reading = source.replace(/\(\d+,\d+\)/g, '')
    const first = chars[cursor]
    cursor += Number(count)
    const last = chars[cursor - 1]
    if (!reading || !first || !last || !Number(count) || reading.length > 128 || first.line !== last.line) continue
    if (!/^[\p{Script=Han}々]+$/u.test(first.line.text.slice(first.start, last.end))) continue
    const spans = (first.line.furigana ??= [])
    spans.push({ start: first.start, end: last.end, reading })
    // 只有完整、顺序正确的音节记录才有独立时钟。没有时钟的署名只占位置。
    const wordTimes = [...source.matchAll(/([ぁ-ゖァ-ヺーゝゞ]+)\((\d+),(\d+)\)/gu)]
    if (!wordTimes.length || wordTimes.map(w => w[1]).join('') !== reading) continue
    if (first.line.kana && !timed.has(first.line)) continue
    const pieces = wordTimes.map(([, text, start, duration]) => ({
      text, startTime: (+start - offsetMs) / 1000, endTime: (+start + +duration - offsetMs) / 1000
    }))
    const lower = first.line.kanaWords?.at(-1)?.startTime ?? first.line.time - 0.1
    if (pieces.some((w,i) => !Number.isFinite(w.endTime) || w.startTime < (pieces[i-1]?.startTime ?? lower) ||
      w.startTime < 0 || w.endTime > (first.line.endTime ?? 604800) + 0.1)) continue
    timed.add(first.line)
    first.line.kana = (first.line.kana ?? '') + reading
    ;(first.line.kanaWords ??= []).push(...pieces)
  }
}
