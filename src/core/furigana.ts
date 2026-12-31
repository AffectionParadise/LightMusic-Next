import { toHiragana } from 'wanakana'
import { japaneseLine, matchesKana } from './japanese'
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

// 将原文假名与词典读音匹配，像「今日」这样的复合词无法逐字分配读音，须保持完整。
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
      if (!matchesKana(literal, reading.slice(at, at + literal.length))) return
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

// 优先明确注音，再用原生假名和对齐的读音轨。无计时短语须完整匹配假名，不猜偏移。
export function sourceFurigana(line: Line, allowHan: boolean, includeTimes = false) {
  let spans = line.furigana?.map((a) => ({ ...a, reading: hiragana(a.reading) }))
  const { text, romanWords, words } = line
  // 仅在拼读和底文范围均可核对时继承时间。片假名转平假名后仍保留原音节边界。
  function bind(start: number, end: number, syllables: Line['kanaWords']) {
    if (!includeTimes || !syllables?.length) return
    const note = spans?.find(n => n.start === start && n.end === end)
    if (!note || note.words?.length) return
    const timed = syllables.map(w => ({ ...w, text: hiragana(w.text.trim()) }))
    if (timed.map(w => w.text).join('') === note.reading) note.words = timed
  }
  for (const note of spans ?? []) {
    if (note.words && includeTimes)
      note.words = note.words.map(w => ({ ...w, text: hiragana(w.text) }))
  }
  if (line.kind || !kanji.test(text) || text.length > 256) return spans
  function match(spelling: string, pronunciation: string, start = 0) {
    const reading = kanaReading(pronunciation)
    if (!reading) return
    spans = mergeReadings(spans, annotate({ surface_form: spelling, reading }, start, true))
  }
  function timed(readingWords: Line['kanaWords']) {
    if (!words.length || !readingWords?.length || words.map(w => w.text).join('') !== text) return
    let cursor = 0,
      i = 0
    for (const word of words) {
      const start = cursor
      cursor += word.text.length
      if (!kanji.test(word.text)) continue
      while (i < readingWords.length && readingWords[i].startTime < word.startTime - 0.035) i++
      let j = i
      while (j < readingWords.length && readingWords[j].startTime < word.endTime - 0.015) j++
      if (
        j > i &&
        Math.abs(readingWords[i].startTime - word.startTime) < 0.04 &&
        Math.abs(readingWords[j - 1].endTime - word.endTime) < 0.05
      ) {
        match(
          word.text,
          readingWords
            .slice(i, j)
            .map((w) => w.text)
            .join(''),
          start
        )
        if (readingWords === line.kanaWords) bind(start, cursor, readingWords.slice(i, j))
      }
    }
  }
  // 同一串相邻汉字可能有不同读音边界。先用假名的真实时间，再按整句读音补未注音处。
  timed(line.kanaWords)
  if (line.kana) match(text, line.kana)
  // 整行假名可包含送假名，也可能只列出汉字的读音。先核对全文，再按音节边界切片；
  // 某个音节跨过两个范围时宁可只显示读音，不能借走相邻字的时钟。
  if (includeTimes && spans?.length && line.kanaWords?.length) {
    const parts = line.kanaWords
    const boundaries = new Map<number, number>([[0, 0]])
    let source = ''
    for (const [i, part] of parts.entries()) {
      source += hiragana(part.text.trim())
      boundaries.set(source.length, i + 1)
    }
    const onlyNotes = spans.map(n => n.reading).join('') === source
    const literal = (from: number, to: number) =>
      onlyNotes ? '' : hiragana(text.slice(from, to)).replace(/[\p{P}\p{S}\s]/gu, '')
    let cursor = 0, expected = ''
    const slices = spans.map(note => {
      expected += literal(cursor, note.start)
      const start = boundaries.get(expected.length)
      expected += note.reading
      cursor = note.end
      return { note, start, end: boundaries.get(expected.length) }
    })
    if (matchesKana(expected + literal(cursor, text.length), source))
      for (const { note, start, end } of slices)
        if (start != null && end != null) bind(note.start, note.end, parts.slice(start, end))
  }
  if (!line.roman || !japaneseLine(text, allowHan || /[ぁ-ゖァ-ヺ]/u.test(line.roman))) return spans
  timed(romanWords)
  if (!spans?.length) match(text, line.roman)
  return spans
}

export function furiganaFor(text: string, tokenize: (text: string) => Token[], allowHan: boolean) {
  const result: Furigana[] = []
  // 表情、半角假名和双语分隔符之后也要保留 UTF-16 偏移。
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
