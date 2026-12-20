import { wordProgress, type Word } from './lyrics'

// Preserve joining across timed syllable boundaries. One run is painted as
// one text node, but the sweep still follows the original, nonuniform times.
const joins = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Thai}]/u
const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const tokens = new Intl.Segmenter(undefined, { granularity: 'word' })
type Measure = (text: string) => number
export type PaintedWord = Word & {
  segments?: { words: Word[]; ends: number[] }
  fragment?: { from: number; to: number; next?: number }
}
function connected(a: string, b: string) {
  return !/\s$/u.test(a) && !/^\s/u.test(b) && joins.test(a) && joins.test(b)
}
function fragments(word: PaintedWord, width: number, measure: Measure, next?: number): PaintedWord[] {
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    word.text.length > 4096 ||
    word.text.length < 2 ||
    measure(word.text) <= width
  )
    return [word]
  // Split at natural wrapping opportunities. Only a single unbreakable
  // oversized token needs the grapheme fallback. Keep one shared note clock.
  const pieces: string[] = []
  for (const { segment } of tokens.segment(word.text)) {
    if (measure(segment) > width) {
      for (const letter of letters.segment(segment)) pieces.push(letter.segment)
    } else pieces.push(segment)
  }
  const weights = pieces.map(measure)
  const total = weights.reduce((a, b) => a + b, 0)
  if (total <= 0) return [word]
  let accumulated = 0
  return pieces.map((text, i) => {
    const from = accumulated / total
    accumulated += weights[i]
    return { ...word, text, fragment: { from, to: accumulated / total, next } }
  })
}
// The mobile motion treats syllables of one Latin word as one visual unit.
// Preserve the original sub-clocks for the highlight, including pauses.
const latinEnd = /[\p{Script=Latin}\p{M}'’]$/u
const latinStart = /^[\p{Script=Latin}'’]/u
function sameLatinWord(prev: Word, next: Word) {
  return (
    latinEnd.test(prev.text) &&
    latinStart.test(next.text) &&
    next.startTime >= prev.startTime &&
    next.startTime - prev.endTime < 0.25 &&
    next.endTime >= prev.endTime
  )
}
export function paintWords(
  words: Word[],
  width: number,
  measure: Measure,
  joinLatin = false
): PaintedWord[] {
  const result: PaintedWord[] = []
  for (let i = 0; i < words.length;) {
    const first = words[i]
    let end = i + 1
    while (end < words.length) {
      const prev = words[end - 1]
      const next = words[end]
      if (!connected(prev.text, next.text) && !(joinLatin && sameLatinWord(prev, next))) break
      end++
    }
    if (end === i + 1) result.push(...fragments(first, width, measure, words[end]?.startTime))
    else {
      const run = words.slice(i, end)
      const text = run.map((w) => w.text).join('')
      let length = 0
      const ends = run.map((w) => (length += measure(w.text)))
      const voice = {
        text,
        startTime: first.startTime,
        endTime: run.at(-1)!.endTime,
        segments: { words: run, ends: ends.map((n, k) => (length > 0 ? n / length : (k + 1) / run.length)) }
      }
      result.push(...fragments(voice, width, measure, words[end]?.startTime))
    }
    i = end
  }
  return result
}
export function paintedProgress(words: PaintedWord[], i: number, t: number) {
  const { segments, fragment } = words[i]
  if (!segments && !fragment) return wordProgress(words, i, t)
  const w = words[i]
  let p = fragment
    ? t < w.startTime
      ? 0
      : t >= w.endTime || t >= (fragment.next ?? Infinity)
        ? 1
        : (t - w.startTime) / (w.endTime - w.startTime)
    : wordProgress(words, i, t)
  if (segments && p < 1) {
    const { words: parts, ends } = segments
    let j = 0
    while (j + 1 < parts.length && t >= parts[j + 1].startTime) j++
    const from = ends[j - 1] ?? 0
    p = from + (ends[j] - from) * wordProgress(parts, j, t)
  }
  if (!fragment) return p
  const { from, to } = fragment
  return to <= from ? Number(p >= to) : Math.min(1, Math.max(0, (p - from) / (to - from)))
}
