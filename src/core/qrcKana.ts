import type { Line } from './lyrics'

// QRC stores character counts and readings in a single header. Credits
// consume entries too. A count is in Unicode characters, layout uses UTF-16.
export function attachQrcKana(raw: string, lines: Line[]) {
  const header = raw.match(/^\[kana:([^\]\r\n]+)\]/im)?.[1]
  if (!header || header.length > 500000) return
  const tokens = [...header.replace(/\(\d+,\d+\)/g, '').matchAll(/(\d{1,2})([ぁ-ゖァ-ヺーゝゞ]+)/gu)]
  if (!tokens.length) return
  const chars = lines.flatMap((line) =>
    [...line.text.matchAll(/[\p{Script=Han}々]/gu)].map((m) => ({
      line,
      start: m.index,
      end: m.index + m[0].length
    }))
  )
  // Never shift the rest of a song by one when a tag is malformed.
  if (tokens.reduce((n, t) => n + Number(t[1]), 0) !== chars.length) return
  let cursor = 0
  for (const [, count, reading] of tokens) {
    const first = chars[cursor]
    cursor += Number(count)
    const last = chars[cursor - 1]
    if (!first || !last || !Number(count) || reading.length > 128 || first.line !== last.line) continue
    if (!/^[\p{Script=Han}々]+$/u.test(first.line.text.slice(first.start, last.end))) continue
    const spans = (first.line.furigana ??= [])
    spans.push({ start: first.start, end: last.end, reading })
  }
}
