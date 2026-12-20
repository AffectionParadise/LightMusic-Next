import {
  parseEslrc,
  parseLqe,
  parseLrcA2,
  parseLyl,
  parseLys,
  parseSPL,
  type LyricLine
} from '@applemusic-like-lyrics/lyric'
import type { Line, Word } from '../../core/lyrics'
import { stamp } from '../../core/neteaseLyrics'
import type { LyricsData } from './lyricFormats'

const readers = {
  alrc: parseLrcA2,
  eslrc: parseEslrc,
  lqe: parseLqe,
  lyl: parseLyl,
  lys: parseLys,
  spl: parseSPL
}

// A leading sequence of LRC timestamps repeats a line. EsLyric instead has
// sung text between square timestamps. Keep ordinary LRC on its own path.
export function musicNotation(raw: string) {
  if (/^\[Lyricify Quick Export\]/im.test(raw) || /^\[lyrics:\s*format@Lyricify Syllable/im.test(raw))
    return 'lqe'
  if (/^\[type:LyricifyLines\]/im.test(raw)) return 'lyl'
  if (/^\[\d+\][^\r\n]*\(\d+,\d+\)/m.test(raw)) return 'lys'
  if (/^\[\d+:\d+(?:\.\d+)?\][^\S\r\n]*[^\s[\]][^[\r\n]*\[\d+:\d+(?:\.\d+)?\]/m.test(raw)) return 'eslrc'
}

const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/[\r\n\u2028\u2029]+/g, ' ') : '')
const valid = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 2 ** 32 - 1
type Syllable = LyricLine['words'][number] & { romanWord?: string; ruby?: { word: string }[] }

// AMLL timestamps are absolute milliseconds. Rebuild the small set of fields
// the player understands instead of forwarding provider objects through IPC.
function voice(row: LyricLine, lineOnly: boolean) {
  if (!Array.isArray(row?.words)) return
  const words: Word[] = [],
    romanWords: Word[] = [],
    furigana: NonNullable<Line['furigana']> = []
  let text = ''
  for (const part of row.words as Syllable[]) {
    const word = clean(part?.word)
    if (!word) continue
    const start = text.length
    text += word
    if (Array.isArray(part.ruby)) {
      const reading = part.ruby
        .map((r) => clean(r?.word))
        .join('')
        .trim()
      if (reading) furigana.push({ start, end: text.length, reading })
    }
    if (!valid(part.startTime) || !valid(part.endTime) || part.endTime < part.startTime) continue
    const timing = { startTime: part.startTime / 1000, endTime: part.endTime / 1000 }
    words.push({ text: word, ...timing })
    const roman = clean(part.romanWord).trim()
    if (roman) romanWords.push({ text: roman, ...timing })
  }
  const time = valid(row.startTime) ? row.startTime / 1000 : (words[0]?.startTime ?? -1)
  if (!text.trim()) return
  const end = valid(row.endTime) && row.endTime / 1000 > time ? row.endTime / 1000 : words.at(-1)?.endTime
  const line: Line = {
    time,
    text,
    words: lineOnly || words.map((w) => w.text).join('') !== text ? [] : words,
    side: row.isDuet === true ? 'end' : 'start'
  }
  if (time >= 0 && end != null && end > time) line.endTime = end
  if (furigana.length) line.furigana = furigana
  const sub = clean(row.translatedLyric).trim()
  if (sub) line.sub = sub
  const roman = clean(row.romanLyric).trim()
  if (romanWords.length) {
    line.romanWords = romanWords
    // Word runs must reconstruct the string used by highlighted lyric views.
    romanWords.forEach((word, i) => {
      if (i) word.text = ' ' + word.text
    })
    line.roman = romanWords.map((w) => w.text).join('')
  } else if (roman) line.roman = roman
  return line
}

function fromLines(rows: LyricLine[], lineOnly = false): LyricsData {
  const voices: Line[] = [],
    pending: Line[] = []
  let duet = false
  for (const row of rows) {
    const line = voice(row, lineOnly)
    if (!line) continue
    duet ||= line.side === 'end'
    // AMLL places a backing part immediately after its lead, including
    // pickups that start earlier. Attach before sorting on start time.
    if (row.isBG === true) {
      const lead = voices.at(-1)
      if (lead) (lead.backing ??= []).push(line)
      else pending.push(line)
    } else {
      if (pending.length) line.backing = pending.splice(0)
      voices.push(line)
    }
  }
  if (!voices.length) for (const line of pending) voices.push(line)
  if (!voices.length) throw Error('No AMLL lyrics')
  if (voices.every((l) => l.time >= 0)) voices.sort((a, b) => a.time - b.time)
  const lyric: string[] = [],
    translation: string[] = [],
    roman: string[] = []
  for (const line of voices) {
    if (!duet) {
      delete line.side
      for (const part of line.backing ?? []) delete part.side
    }
    const start = Math.round(line.time * 1000)
    const tag = start >= 0 ? stamp(start) : ''
    const text = line.words.length
      ? line.words
          .map(
            (w) =>
              '<' +
              (Math.round(w.startTime * 1000) - start) +
              ',' +
              Math.round((w.endTime - w.startTime) * 1000) +
              '>' +
              w.text
          )
          .join('')
      : line.text
    lyric.push(tag + text)
    if (line.endTime) lyric.push(stamp(Math.round(line.endTime * 1000)))
    if (line.sub) translation.push(tag + line.sub)
    if (line.roman) roman.push(tag + line.roman)
  }
  return {
    voices,
    lyric: lyric.join('\n'),
    translation: translation.join('\n') || undefined,
    roman: roman.join('\n') || undefined
  }
}

export function amllJson(raw: string) {
  // Avoid treating second-based subtitle arrays or Li Zhi's lines as AMLL.
  const data = JSON.parse(raw)
  const rows = Array.isArray(data)
    ? data
    : (data?.lyricLines ?? data?.lines ?? data?.data?.lines ?? data?.lyrics)
  if (
    !Array.isArray(rows) ||
    !rows.some(
      (r) =>
        Array.isArray(r?.words) &&
        ('startTime' in r || r.words.some((w: Syllable) => typeof w?.word === 'string'))
    )
  )
    return
  return fromLines(rows)
}

export function musicLyrics(raw: string, format: string) {
  if (!Object.hasOwn(readers, format)) return
  const read = readers[format as keyof typeof readers]
  return fromLines(read(raw), format === 'lyl')
}
