import { graphemeParts } from './lyricSegmentation'
import type { Line, Syllable, Word } from './lyrics'

export type CalibrationTarget = { index: number; word?: number }
export type CalibrationDraft = { start: number; end: number; text: string; translation?: string }
export type CalibrationState = { lines: Line[]; target: CalibrationTarget }

const ms = (seconds: number) => Math.round(seconds * 1000)
const valid = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 604800000

export function calibrationEnd(lines: Line[], index: number, duration: number) {
  const line = lines[index]
  const end = line.words.reduce((max, word) => Math.max(max, word.endTime), line.endTime ?? line.time)
  if (end > line.time) return end
  const next = lines[index + 1]?.time ?? duration
  return next > line.time ? next : line.time + 0.1
}

// 编辑本行任一字前，合成时间仅存在于编辑器中。
export function calibrationWords(line: Line, end: number): Word[] {
  if (line.words.length) return line.words
  const parts = line.wordSegments ?? graphemeParts(line.text)
  const at = (i: number) => ms(line.time + ((end - line.time) * i) / parts.length) / 1000
  return parts.map((text, i) => ({ text, startTime: at(i), endTime: at(i + 1) }))
}

export function calibrationDraft({ lines, target: { index, word } }: CalibrationState, duration: number): CalibrationDraft {
  const line = lines[index]
  const end = calibrationEnd(lines, index, duration)
  if (word === undefined) return { start: ms(line.time), end: ms(end), text: line.text, translation: line.sub ?? '' }
  const item = calibrationWords(line, end)[word]
  return { start: ms(item.startTime), end: ms(item.endTime), text: item.text }
}

function moveTimes(from: number, to: number, start: number, end: number) {
  function move(n: number) {
    const time = start + (n - from) * (to > from ? (end - start) / (to - from) : 1)
    return Math.max(0, ms(time)) / 1000
  }
  function shift<T extends Word>(word: T) {
    return { ...word, startTime: move(word.startTime), endTime: move(word.endTime) }
  }
  function syllable(s: Syllable) {
    return { ...shift(s), ...(s.ruby && { ruby: s.ruby.map(shift) }) }
  }
  function word(w: Word) {
    return { ...shift(w), ...(w.syllables && { syllables: w.syllables.map(syllable) }) }
  }
  function line(v: Line): Line {
    return {
      ...v, time: move(v.time), words: v.words.map(word),
      ...(v.endTime !== undefined && { endTime: move(v.endTime) }),
      ...(v.furigana && { furigana: v.furigana.map(note =>
        note.words ? { ...note, words: note.words.map(shift) } : note) }),
      ...(v.kanaWords && { kanaWords: v.kanaWords.map(syllable) }),
      ...(v.subWords && { subWords: v.subWords.map(syllable) }),
      ...(v.romanWords && { romanWords: v.romanWords.map(syllable) }),
      ...(v.providedRomanWords && { providedRomanWords: v.providedRomanWords.map(syllable) }),
      ...(v.backing && { backing: v.backing.map(line) }),
      ...(v.alternateTexts && { alternateTexts: v.alternateTexts.map(t =>
        t.syllables ? { ...t, syllables: t.syllables.map(syllable) } : t) })
    }
  }
  return { line, word }
}

export function calibrate(state: CalibrationState, draft: CalibrationDraft, duration: number): CalibrationState {
  const { lines, target: { index, word } } = state
  const row = lines[index]
  if (!row || !valid(draft.start) || !valid(draft.end) || draft.end <= draft.start ||
    !draft.text.length || draft.text.length > 65536 || (word === undefined && !draft.text.trim()))
    throw Error('Invalid interval or text')
  const before = calibrationDraft(state, duration)
  const start = draft.start / 1000
  const end = draft.end / 1000
  const finish = calibrationEnd(lines, index, duration)
  const retimed = before.start !== draft.start || before.end !== draft.end
  let next = { ...row }
  if (word === undefined) {
    if (start < (lines[index - 1]?.time ?? 0) || start > (lines[index + 1]?.time ?? Infinity))
      throw Error('Out of order')
    if (retimed) next = { ...moveTimes(row.time, finish, start, end).line(row), time: start, endTime: end }
    if (draft.text !== row.text) {
      next.words = []
      next.text = draft.text
      delete next.estimatedWordTiming
    }
    if (draft.translation !== undefined && draft.translation !== (row.sub ?? '')) {
      next.sub = draft.translation || undefined
      delete next.subWords
      next.alternateTexts = next.alternateTexts?.filter(t => t.role !== 'translation' || t.text !== row.sub)
    }
  } else {
    const words = calibrationWords(row, finish).slice()
    const item = words[word]
    if (!item || start < (words[word - 1]?.startTime ?? row.time) ||
        start > (words[word + 1]?.startTime ?? finish) || end > finish) throw Error('Outside line')
    const position = words.slice(0, word).reduce((count, w) => count + w.text.length, 0)
    const transform = moveTimes(item.startTime, item.endTime, start, end)
    words[word] = retimed ? transform.word(item) : { ...item }
    // 单词校时只联动有明确文字或时间归属的注音。独立翻译及读音轨的时间保持原样。
    if (retimed && item.text === draft.text && row.text.startsWith(item.text, position)) {
      if (row.furigana) next.furigana = row.furigana.map(note =>
        note.words && note.start >= position && note.end <= position + item.text.length
          ? { ...note, words: note.words.map(transform.word) } : note)
      const retimeKana = (parts: Word[]) => {
        const from = parts.findIndex(w => w.startTime === item.startTime)
        const until = parts.findIndex((w, i) => i >= from && w.endTime === item.endTime)
        if (from < 0 || until < from) return parts
        return parts.map((w, i) => i >= from && i <= until ? transform.word(w) : w)
      }
      if (row.kanaWords) next.kanaWords = retimeKana(row.kanaWords)
      if (row.alternateTexts) next.alternateTexts = row.alternateTexts.map(t =>
        (t.role === 'kana' || t.role === 'furigana') && t.syllables
          ? { ...t, syllables: retimeKana(t.syllables) } : t)
    }
    words[word].startTime = start
    words[word].endTime = end
    if (item.text !== draft.text) {
      if (row.text.slice(position, position + item.text.length) !== item.text) throw Error('Ambiguous word')
      next.text = row.text.slice(0, position) + draft.text + row.text.slice(position + item.text.length)
      words[word].text = draft.text
      delete words[word].syllables
    }
    next.words = words
    delete next.estimatedWordTiming
  }
  if (next.text !== row.text) {
    delete next.wordSegments
    delete next.furigana
  }
  const changed = lines.slice()
  changed[index] = next
  return { ...state, lines: changed }
}

export type CalibrationHistory = { past: CalibrationState[]; current: CalibrationState; future: CalibrationState[] }
export function revise(history: CalibrationHistory, action: 'undo' | 'redo' | CalibrationState): CalibrationHistory {
  const { past, current, future } = history
  if (action === 'undo')
    return past.length ? { past: past.slice(0, -1), current: past.at(-1)!, future: [...future, current] } : history
  if (action === 'redo')
    return future.length ? { past: [...past, current], current: future.at(-1)!, future: future.slice(0, -1) } : history
  return { past: [...past.slice(-39), current], current: action, future: [] }
}
