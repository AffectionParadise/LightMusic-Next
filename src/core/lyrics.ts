import { align } from './alignment'
export type Word = { text: string; startTime: number; endTime: number }
export type Line = {
  time: number
  text: string
  words: Word[]
  endTime?: number
  sub?: string
  roman?: string
}
const wordSegments = new Intl.Segmenter(undefined, { granularity: 'word' })
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const timing = /<(-?\d+),(-?\d+)>/g
export function lyricDownload(raw: string | undefined, verbatim: boolean) {
  const text = verbatim ? raw : raw?.replace(timing, '')
  if (!text?.trim()) return
  return { text, ext: /<-?\d+,-?\d+>/.test(text) ? '.lml' : '.lrc' }
}

// Timing markers refer to offsets in the unmarked string. A marker in a
// combining sequence belongs to the next whole grapheme, as in HighlightLyric.
function timedWords(content: string, text: string): Word[] {
  if (text === content) return []
  const clusters = graphemes.segment(text)
  const starts: { index: number; start: number; length: number }[] = []
  let removed = 0
  for (const match of content.matchAll(timing)) {
    let index = match.index - removed
    removed += match[0].length
    const cluster = clusters.containing(index)
    if (cluster && cluster.index !== index) index = cluster.index + cluster.segment.length
    const start = Number(match[1])
    const length = Number(match[2])
    if (index >= text.length || !Number.isSafeInteger(start) || !Number.isSafeInteger(length)) continue
    const previous = starts.at(-1)
    if (previous && previous.index >= index) continue
    if (!previous && index > 0)
      starts.push({ index: 0, start: Math.min(0, start), length: Math.max(0, start) })
    starts.push({ index, start: Math.max(start, previous?.start ?? start), length: Math.max(0, length) })
  }
  return starts.map(({ index, start, length }, i) => ({
    text: text.slice(index, starts[i + 1]?.index),
    startTime: start / 1000,
    endTime: (start + length) / 1000
  }))
}

function parseTrack(raw: string, secondary = false, offset = 0, keepEmpty = false) {
  const timed: Line[] = [],
    plain: Line[] = []
  const rows = raw.replace(/^\uFEFF/, '').split(/\r\n|[\r\n\v\f\u0085\u2028\u2029]/)
  while (rows.length && !rows.at(-1)) rows.pop()
  let expanded = 0
  for (const source of rows) {
    const row = (secondary ? source.replace(timing, '') : source).replace(/\t/g, '').trim()
    if (timed.length >= 50000 || plain.length >= 50000 || expanded > 4000000) break
    const off = row.match(/\[offset:([-+]?\d+)\]/i)
    if (off && Number.isSafeInteger(Number(off[1]))) {
      offset = Number(off[1]) / 1000
    }
    const times = [...row.matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?]/g)]
    const content = row.slice(row.lastIndexOf(']') + 1).trim()
    if (!times.length) {
      if (row || secondary) plain.push({ time: -1, text: row.replace(timing, ''), words: [] })
      continue
    }
    const text = content.replace(timing, '')
    const relative = timedWords(content, text)
    for (const [, min, sec, frac] of times) {
      if (timed.length >= 50000 || (expanded += content.length) > 4000000) break
      const time = Number(min) * 60 + Number(sec) + Number('0.' + (frac || '0')) - offset
      if (!Number.isFinite(time)) continue
      if (!text.trim() && !keepEmpty) {
        const last = timed.at(-1)
        if (last && !last.endTime && time > last.time) last.endTime = time
        continue
      }
      const words = relative.map((w) => ({
        text: w.text,
        startTime: time + w.startTime,
        endTime: time + w.endTime
      }))
      timed.push({ time, text, words })
    }
  }
  const timedTrack = timed.some((l) => l.text)
  return { offset, timed: timedTrack, lines: timedTrack ? timed.sort((a, b) => a.time - b.time) : plain }
}
export function parseLyric(raw: string, translation = '', roman = ''): Line[] {
  const original = parseTrack(raw)
  const { lines } = original
  function attach(raw: string, key: 'sub' | 'roman') {
    if (!raw) return
    const secondary = parseTrack(raw, true, original.offset, original.timed)
    if (original.timed && secondary.timed) align(lines, secondary.lines, key)
    else if (secondary.lines.length === lines.length)
      lines.forEach((l, i) => {
        l[key] = secondary.lines[i].text
      })
  }
  attach(translation, 'sub')
  attach(roman, 'roman')
  if (original.timed) for (const l of lines) if (l.time < 0) l.time = 0
  if (lines[0]?.time >= 3) lines.unshift({ time: 0, text: '···', words: [] })
  return lines
}
// Only the scrolling view needs instrumental cues. Keep export, translation
// alignment and desktop lyric indices tied to the source rows.
export function withInterludes(lines: Line[]) {
  const result: Line[] = []
  for (const [i, line] of lines.entries()) {
    result.push(line)
    const next = lines[i + 1]
    if (!next || line.time < 0 || line.text === '···' || next.text === '···') continue
    const last = line.words.reduce((t, w) => Math.max(t, w.endTime), line.endTime ?? line.time)
    // Avoid guessing the end of a held note in ordinary line-timed LRC.
    if (last > line.time && next.time - last >= 4)
      result.push({ time: last, text: '···', words: [], endTime: next.time })
  }
  return result
}

export function currentLine(lines: Line[], seconds: number) {
  if (lines[0]?.time < 0) return -1
  let lo = 0,
    hi = lines.length
  while (lo < hi) {
    const m = (lo + hi) >>> 1
    if (lines[m].time <= seconds) lo = m + 1
    else hi = m
  }
  return lo - 1
}
export function lineEnd(lines: Line[], index: number, duration: number, offset: number) {
  return lines[index]?.endTime ?? lines[index + 1]?.time ?? duration + offset
}

export function introCountdown(lines: Line[], time: number) {
  const first = lines[lines[0]?.text === '···' ? 1 : 0]
  if (!first || first.time < 0) return
  const remaining = Math.ceil(first.time - time)
  if (remaining >= 1 && remaining <= 3) return ['•', '• •', '• • •'][remaining - 1]
}

// One advancing edge even when timestamps overlap. Zero-length punctuation
// lights up immediately and borrows the motion of the syllable next to it.
export function wordProgress(words: Word[], i: number, time: number) {
  const w = words[i]
  if (time < w.startTime) return 0
  if (time >= w.endTime || time >= words[i + 1]?.startTime) return 1
  return (time - w.startTime) / (w.endTime - w.startTime)
}

// Give line-timed lyrics a continuous sweep. Keep words together when wrapping,
// but lift individual CJK characters and never split a grapheme cluster.
export function lyricWords(line: Line, end: number, measure?: (text: string) => number): Word[] {
  if (line.words.length || line.time < 0 || end <= line.time || line.text.length > 4096) return line.words
  const parts: Word[] = []
  let count = 0
  function append(text: string, length: number) {
    const startTime = count
    count += measure ? Math.max(0, measure(text)) : length
    parts.push({ text, startTime, endTime: count })
  }
  for (const { segment } of wordSegments.segment(line.text)) {
    const chars = Array.from(graphemes.segment(segment), (g) => g.segment)
    if (
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(segment) ||
      (measure && /^[\p{Script=Latin}\p{M}\p{N}'’]+$/u.test(segment))
    ) {
      for (const char of chars) append(char, 1)
    } else append(segment, segment.trim() ? chars.length : 0)
  }
  const step = (end - line.time) / Math.max(1, count)
  return parts.map(({ text, startTime, endTime }) => ({
    text,
    startTime: line.time + startTime * step,
    endTime: line.time + endTime * step
  }))
}
export function timeline(lines: Line[], duration: number, translate = true, romanization = false) {
  return {
    isWordByWord: lines.some((l) => l.words.length > 0),
    lines: lines
      .filter((l) => l.time >= 0)
      .map((l, i, a) => {
        const startTime = l.time,
          last = l.words.reduce((t, w) => Math.max(t, w.endTime), l.endTime ?? startTime),
          next = a[i + 1]?.time ?? duration,
          endTime = last > startTime ? last : next > startTime ? next : startTime + 0.1
        return {
          id: String(i),
          startTime,
          endTime,
          fullText: l.text,
          translation:
            [!romanization && l.roman, translate && l.sub].filter(Boolean).join('\n') || undefined,
          romanization: romanization ? l.roman : undefined,
          words: l.words.length
            ? l.words
            : Array.from(wordSegments.segment(l.text), ({ segment, index }) => ({
                text: segment,
                startTime: startTime + ((endTime - startTime) * index) / l.text.length,
                endTime: startTime + ((endTime - startTime) * (index + segment.length)) / l.text.length
              }))
        }
      })
  }
}
