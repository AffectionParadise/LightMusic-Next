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

// 连续起始时间戳表示 LRC 重复行，EsLyric 则在方括号时间戳间有唱词，普通 LRC 单独处理。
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
type Syllable = LyricLine['words'][number] & { romanWord?: string; ruby?: { word: string; startTime: number; endTime: number }[] }

// AMLL 使用绝对毫秒，仅重建播放器理解的字段，禁止通过 IPC 透传来源对象。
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
      if (reading) {
        const pieces = part.ruby.flatMap(r => valid(r?.startTime) && valid(r.endTime) && r.endTime >= r.startTime
          ? [{ text: clean(r.word), startTime: r.startTime / 1000, endTime: r.endTime / 1000 }] : [])
        const timed = pieces.length && pieces.map(p => p.text).join('') === reading
        furigana.push({ start, end: text.length, reading, ...(timed && { words: pieces }) })
      }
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
    // 逐字片段拼接后须还原高亮歌词视图使用的字符串。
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
    // AMLL 将伴唱紧跟主唱存放，即使伴唱先起，也应先关联再按起点排序。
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
  // 避免将以秒计时的字幕数组或荔枝文本误判为 AMLL。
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
