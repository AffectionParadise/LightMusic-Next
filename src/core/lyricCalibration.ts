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

// The synthetic clock lives only in the editor until a word of this line is edited.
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
    words[word] = retimed ? moveTimes(item.startTime, item.endTime, start, end).word(item) : { ...item }
    words[word].startTime = start
    words[word].endTime = end
    if (item.text !== draft.text) {
      const position = words.slice(0, word).reduce((count, w) => count + w.text.length, 0)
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
