import { toHiragana } from 'wanakana'
import { japaneseLine } from './japanese'
import type { Line, Furigana } from './lyrics'

type Token = { surface_form: string; reading?: string }
const kanji = /[\p{Script=Han}々]/u
const hiragana = (text: string) => toHiragana(text.normalize('NFKC'), { passRomaji: true })

export function needsFurigana(line: Line, allowHan: boolean): boolean {
  return (
    (!line.kind &&
      japaneseLine(line.text, allowHan) &&
      [...line.text.matchAll(/[\p{Script=Han}々]/gu)].some(
        (m) => !line.furigana?.some((r) => r.start <= m.index && r.end > m.index)
      )) ||
    !!line.backing?.some((l) => needsFurigana(l, allowHan))
  )
}

// Match literal kana in the spelling against the dictionary reading. Keep a
// compound intact, since readings like 今日 cannot be assigned kanji by kanji.
function annotate(token: Token, offset: number, phonetic = false): Furigana[] {
  if (!token.reading || !kanji.test(token.surface_form)) return []
  const reading = hiragana(token.reading)
  if (!/^[ぁ-ゖーゝゞ]+$/u.test(reading) || reading.length > 128) return []
  const runs = [...token.surface_form.matchAll(/[\p{Script=Han}々]+|[^\p{Script=Han}々]+/gu)]
  const failed = new Set<number>()
  function match(i: number, at: number): Furigana[] | undefined {
    if (i === runs.length) return at === reading.length ? [] : undefined
    const id = i * 129 + at
    if (failed.has(id)) return
    failed.add(id)
    const run = runs[i]
    if (!kanji.test(run[0])) {
      const kana = hiragana(run[0])
      if (!phonetic) return reading.startsWith(kana, at) ? match(i + 1, at + kana.length) : undefined
      const literal = kana.replace(/[\p{P}\p{S}\s]/gu, '')
      for (let j = 0; j < literal.length; j++) {
        const c = literal[j]
        if (
          reading[at + j] !== c &&
          !(
            (c === 'は' && reading[at + j] === 'わ') ||
            (c === 'を' && reading[at + j] === 'お') ||
            (c === 'へ' && reading[at + j] === 'え')
          )
        )
          return
      }
      return match(i + 1, at + literal.length)
    }
    const start = offset + run.index
    for (
      let end = i === runs.length - 1 ? reading.length : at + 1;
      end <= reading.length && end > at;
      end++
    ) {
      const rest = match(i + 1, end)
      if (rest) return [{ start, end: start + run[0].length, reading: reading.slice(at, end) }, ...rest]
    }
  }
  return match(0, 0) ?? []
}

function kanaReading(text: string) {
  const value = text.normalize('NFKC').toLowerCase().trim()
  if (!value || value.length > 512 || /[^a-zāīūēōâîûêôぁ-ゖァ-ヺー\s'’.,!?、。・-]/u.test(value)) return ''
  const reading = value
    .replace(/[āâ]/g, 'aa')
    .replace(/[īî]/g, 'ii')
    .replace(/[ūû]/g, 'uu')
    .replace(/[ēê]/g, 'ei')
    .replace(/[ōô]/g, 'ou')
    .replace(/[’]/g, "'")
    .replace(/[\s.,!?、。・-]+/g, ' ')
    .replace(/\bn (?=[aiueoy])/g, "n'")
    .replaceAll(' ', '')
  const kana = toHiragana(reading)
  return /^[ぁ-ゖー]+$/u.test(kana) ? kana : ''
}

export function mergeReadings(primary: Furigana[] = [], extra: Furigana[] = []) {
  const spans = [
    ...primary,
    ...extra.filter((b) => !primary.some((a) => a.start < b.end && b.start < a.end))
  ]
  return spans.length ? spans.sort((a, b) => a.start - b.start) : undefined
}

// Prefer explicit ruby, then native kana and aligned pronunciation tracks.
// Require a complete kana match for untimed phrases, never guess offsets.
export function sourceFurigana(line: Line, allowHan: boolean) {
  let spans = line.furigana?.map((a) => ({ ...a, reading: hiragana(a.reading) }))
  const { text, romanWords, words } = line
  if (line.kind || !kanji.test(text) || text.length > 256) return spans
  function match(spelling: string, pronunciation: string, start = 0) {
    const reading = kanaReading(pronunciation)
    if (!reading) return
    spans = mergeReadings(spans, annotate({ surface_form: spelling, reading }, start, true))
  }
  if (line.kana) match(text, line.kana)
  if (!line.roman || !japaneseLine(text, allowHan || /[ぁ-ゖァ-ヺ]/u.test(line.roman))) return spans
  if (words.length && romanWords?.length && words.map((w) => w.text).join('') === text) {
    let cursor = 0,
      i = 0
    for (const word of words) {
      const start = cursor
      cursor += word.text.length
      if (!kanji.test(word.text)) continue
      while (i < romanWords.length && romanWords[i].startTime < word.startTime - 0.035) i++
      let j = i
      while (j < romanWords.length && romanWords[j].startTime < word.endTime - 0.015) j++
      if (
        j > i &&
        Math.abs(romanWords[i].startTime - word.startTime) < 0.04 &&
        Math.abs(romanWords[j - 1].endTime - word.endTime) < 0.05
      )
        match(
          word.text,
          romanWords
            .slice(i, j)
            .map((w) => w.text)
            .join(''),
          start
        )
    }
  }
  if (!spans?.length) match(text, line.roman)
  return spans
}

export function furiganaFor(text: string, tokenize: (text: string) => Token[], allowHan: boolean) {
  const result: Furigana[] = []
  // Preserve UTF-16 offsets, even after emoji, half-width kana or bilingual separators.
  for (const fragment of text.matchAll(/[^|｜\/／\t　（()）【】]+/gu)) {
    if (!japaneseLine(fragment[0], allowHan) || !kanji.test(fragment[0])) continue
    let cursor = 0
    for (const token of tokenize(fragment[0])) {
      const start = fragment[0].indexOf(token.surface_form, cursor)
      if (start < 0) continue
      cursor = start + token.surface_form.length
      result.push(...annotate(token, fragment.index + start))
    }
  }
  return result
}
