import { attachQrcKana } from './qrcKana'
import { lyricRow, normalizeLyricTags } from './lyricText'
import { align } from './alignment'
type TimedText = { text: string; startTime: number; endTime: number }
export type Syllable = TimedText & { ruby?: TimedText[]; endsWithSpace?: boolean; obscene?: boolean; emptyBeat?: number }
export type Word = TimedText & { syllables?: Syllable[] }
export type AlternateText = { role: string; language?: string; text: string; syllables?: Syllable[] }
export type LyricDocumentMeta = {
  song?: { key?: string; title?: string; artist?: string; album?: string; durationMs?: number }
  source?: 'local' | 'imported' | 'online' | 'embedded' | 'navidrome'
  offsetMs?: number
  lyrics?: {
    title?: string
    artist?: string
    sourceChorusRanges?: { startTime: number; endTime: number }[]
    ttml?: { timingMode?: 'Word' | 'Line'; agents?: Record<string, { id: string; name?: string; type?: string }> }
  }
}
export type Furigana = { start: number; end: number; reading: string }
export type Line = {
  wordSegments?: string[]
  furigana?: Furigana[]
  time: number
  text: string
  words: Word[]
  endTime?: number
  sub?: string
  subWords?: Word[]
  kana?: string
  roman?: string
  providedRoman?: string
  providedRomanWords?: Word[]
  romanWords?: Word[]
  alternateTexts?: AlternateText[]
  estimatedWordTiming?: boolean
  songPart?: string
  blockIndex?: number
  isChorus?: boolean
  chorusOrigin?: 'source' | 'text'
  // Only the first source line carries the file header. It is never a playback offset.
  documentMeta?: LyricDocumentMeta
  id?: string
  agent?: string
  singer?: 'male' | 'female' | 'both'
  side?: 'start' | 'end'
  backing?: Line[]
  // Reading-only text adjacent to a timed line. Never included in the seek index.
  before?: string[]
  after?: string[]
  kind?: 'instrumental'
}
const wordSegments = new Intl.Segmenter(undefined, { granularity: 'word' })
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const timing = /<(-?\d+),(-?\d+)>/g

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

// A TTML part has an independent clock. Keep its actual end even if the next
// singer starts before it finishes. The embedded markers are relative ms.
export function timedPart(start: number, end: number, content: string): Line {
  const text = content.replace(timing, '')
  const words = timedWords(content, text).map((w) => ({
    text: w.text,
    startTime: Math.round(start + w.startTime * 1000) / 1000,
    endTime: Math.round(start + w.endTime * 1000) / 1000
  }))
  return {
    text,
    time: start / 1000,
    endTime: Number.isFinite(end) && end > start ? end / 1000 : undefined,
    words
  }
}

// Preserve original placement before sorting valid clocks. Keep the binary
// search timeline free of untimed entries, even when the song starts with prose.
export function arrangeVoices(lines: Line[]) {
  const timed: Line[] = [],
    plain: Line[] = []
  for (const line of lines) {
    if (Number.isFinite(line.time) && line.time >= 0) {
      if (!timed.length && plain.length) line.before = plain.map((l) => l.text)
      timed.push(line)
    } else {
      const loose = { ...line, time: -1, words: [], endTime: undefined }
      if (timed.length) (timed[timed.length - 1].after ??= []).push(line.text)
      else plain.push(loose)
    }
  }
  return timed.length ? timed.sort((a, b) => a.time - b.time) : plain
}

function parseTrack(raw: string, secondary = false, offset = 0, keepEmpty = false) {
  raw = normalizeLyricTags(raw)
  const timed: Line[] = [],
    plain: Line[] = []
  const rows = raw.replace(/^\uFEFF/, '').split(/\r\n|[\r\n\v\f\u0085\u2028\u2029]/)
  while (rows.length && !rows.at(-1)) rows.pop()
  // The last offset applies to the entire file, including rows above it.
  for (const off of raw.matchAll(/\[offset:\s*([-+]?\d+)\s*\]/gi))
    if (Number.isSafeInteger(Number(off[1]))) offset = Number(off[1]) / 1000
  let expanded = 0
  for (const source of rows) {
    const row = source.replace(/\t/g, '').trim()
    if (timed.length >= 50000 || plain.length >= 50000 || expanded > 4000000) break
    const { times, text, content, annotation } = lyricRow(row)
    if (!times.length) {
      if (text || (secondary && !annotation)) {
        plain.push({ time: -1, text, words: [] })
        const last = timed.at(-1)
        if (!secondary && last && text) (last.after ??= []).push(text)
      }
      continue
    }
    const relative = timedWords(content, text)
    for (const start of times) {
      if (timed.length >= 50000 || (expanded += content.length) > 4000000) break
      const time = start - offset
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
      const line: Line = { time, text, words }
      if (!secondary && !timed.length && plain.length) line.before = plain.map((l) => l.text)
      timed.push(line)
    }
  }
  const timedTrack = timed.some((l) => l.text)
  return { offset, timed: timedTrack, lines: timedTrack ? timed.sort((a, b) => a.time - b.time) : plain }
}
export function parseLyric(raw: string, translation = '', roman = '', voices?: Line[], kana = ''): Line[] {
  const rows = voices?.length
    ? arrangeVoices(voices.map((l) => ({ ...l, ...(l.after && { after: [...l.after] }) })))
    : undefined
  const original = rows ? { timed: rows[0]?.time >= 0, offset: 0, lines: rows } : parseTrack(raw)
  const { lines } = original
  function attach(raw: string, key: 'sub' | 'roman' | 'kana') {
    if (!raw) return
    const secondary = parseTrack(raw, true, original.offset, original.timed)
    if (original.timed && secondary.timed) align(lines, secondary.lines, key)
    else if (secondary.lines.length === lines.length)
      lines.forEach((l, i) => {
        l[key] = secondary.lines[i].text
      })
  }
  // Keyed TTML annotations were already attached before sorting. Only use
  // time matching for a separately supplied, otherwise missing track.
  if (!voices?.some((l) => l.sub)) attach(translation, 'sub')
  if (!voices?.some((l) => l.roman)) attach(roman, 'roman')
  if (kana) attach(kana, 'kana')
  if (!voices && original.timed) attachQrcKana(raw, lines)
  if (original.timed) for (const l of lines) if (l.time < 0) l.time = 0
  if (lines[0]?.time >= 3) {
    let first = lines[0].time
    for (const line of lines) for (const other of line.backing ?? []) first = Math.min(first, other.time)
    if (first >= 3) lines.unshift({ time: 0, endTime: first, kind: 'instrumental', text: '···', words: [] })
  }
  return lines
}
// Only the scrolling view needs instrumental cues. Keep export, translation
// alignment and desktop lyric indices tied to the source rows.
export function withInterludes(lines: Line[]) {
  const result: Line[] = []
  let last = -Infinity
  for (const [i, line] of lines.entries()) {
    result.push(line)
    const next = lines[i + 1]
    if (!next || line.time < 0 || line.kind === 'instrumental' || next.kind === 'instrumental') continue
    for (const voice of [line, ...(line.backing ?? [])]) {
      last = Math.max(last, voice.endTime ?? voice.time)
      for (const word of voice.words) last = Math.max(last, word.endTime)
    }
    let start = next.time
    for (const voice of next.backing ?? []) start = Math.min(start, voice.time)
    if (last > line.time && start - last >= 4)
      result.push({ time: last, text: '···', words: [], endTime: start, kind: 'instrumental' })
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
  const line = lines[index]
  if (line?.endTime != null) return line.endTime
  let lo = index + 1,
    hi = lines.length
  if (line && lines[lo]?.time === line.time) {
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (lines[mid].time <= line.time) lo = mid + 1
      else hi = mid
    }
  }
  return lines[lo]?.time ?? duration + offset
}

export function introCountdown(lines: Line[], time: number) {
  const first = lines[lines[0]?.kind === 'instrumental' ? 1 : 0]
  if (!first || first.time < 0) return
  const start = lines[0]?.kind === 'instrumental' ? (lines[0].endTime ?? first.time) : first.time
  const remaining = Math.ceil(start - time)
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
// Canvas-based Folia styles accept text subtitles, not DOM ruby. Preserve
// original glyphs and word clocks, and send the readings on the subtitle track.
export function combinedSubtitle(line: Line, translate: boolean, separateRoman: boolean) {
  return [kanaSubtitle(line), !separateRoman && line.roman, translate && line.sub].filter(Boolean).join('\n') || undefined
}

function kanaSubtitle(line: Line) {
  if (!line.furigana?.length) return
  let text = '',
    from = 0
  for (const note of line.furigana) {
    text += line.text.slice(from, note.start) + note.reading
    from = note.end
  }
  return text + line.text.slice(from)
}

type TrackChoice = 'translation' | 'roman' | 'both' | 'none' | 'document'

// Transport the real secondary clocks separately from the legacy combined display subtitle.
export function vocalTracks(line: Line, translate: boolean, roman: boolean, document = false, clocks = true) {
  const reading = line.roman ?? (document ? line.providedRoman : undefined)
  const alternates = (line.alternateTexts ?? []).filter(({ role }) =>
    role === 'translation' ? translate : role === 'romanization' ? roman : document
  )
  function add(role: string, text?: string, syllables?: Word[]) {
    if (!text || !syllables?.length || alternates.some(a => a.role === role && a.text === text)) return
    alternates.push({ role, text, syllables })
  }
  if (translate) add('translation', line.sub, line.subWords)
  if (roman) add('romanization', reading, line.romanWords ?? line.providedRomanWords)
  return {
    translation: translate ? line.sub : undefined,
    romanization: roman ? reading : undefined,
    ...(line.agent && { agentId: line.agent }),
    ...(alternates.length && { alternateTexts: clocks ? alternates : alternates.map(({ role, language, text }) => ({ role, language, text })) })
  }
}

function vocalEnd(line: Line, next: number) {
  const last = line.words.reduce((t, w) => Math.max(t, w.endTime), line.endTime ?? line.time)
  return last > line.time ? last : next > line.time ? next : line.time + 0.1
}

export function timeline(lines: Line[], duration: number, translate = true, romanization = false, choice?: TrackChoice) {
  const document = choice === 'document'
  const tracks = (line: Line) => vocalTracks(
    (choice === 'both' || choice === 'roman') && !line.roman && line.providedRoman
      ? { ...line, roman: line.providedRoman } : line,
    !choice ? translate : document || choice === 'translation' || choice === 'both',
    !choice || document || choice === 'roman' || choice === 'both', document)
  return {
    isWordByWord: lines.some((l) => !l.estimatedWordTiming && l.words.length > 0),
    lines: lines
      .filter((l) => l.time >= 0)
      .map((l, i, a) => {
        const startTime = l.time,
          endTime = vocalEnd(l, a[i + 1]?.time ?? duration)
        const secondary = tracks(l)
        const backgroundVocals = l.backing?.map(v => ({
          text: v.text, startTime: v.time, endTime: vocalEnd(v, endTime), words: v.words, ...tracks(v)
        }))
        return {
          id: l.id ?? String(i),
          startTime,
          endTime,
          fullText: l.text,
          ...secondary,
          ...(l.songPart && { songPart: l.songPart }),
          ...(l.blockIndex !== undefined && { blockIndex: l.blockIndex }),
          ...(l.isChorus !== undefined && { isChorus: l.isChorus }),
          ...(l.chorusOrigin && { chorusOrigin: l.chorusOrigin }),
          ...(backgroundVocals?.length && { backgroundVocals }),
          ...((l.estimatedWordTiming || (!document && !l.words.length)) && { estimatedWordTiming: true }),
          ...(l.wordSegments && { wordSegments: l.wordSegments }),
          translation: choice ? secondary.translation : combinedSubtitle(l, translate, romanization),
          romanization: choice || romanization ? secondary.romanization : undefined,
          words: document || l.words.length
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
