import type { Line, Word } from './lyrics'
import type { LyricSegmentRow } from '../shared/lyricSegmentation'

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const words = new Intl.Segmenter(undefined, { granularity: 'word' })

export function lyricTextDigest(text: string) {
  let hash = 2166136261
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function graphemeParts(text: string) {
  return Array.from(graphemes.segment(text), ({ segment }) => segment)
}

export function segmentCuts(text: string, parts: string[]) {
  if (!parts.length || parts.some((part) => !part) || parts.join('') !== text) return
  const total = graphemeParts(text)
  const boundaries = new Set<number>([0])
  for (const part of graphemes.segment(text)) boundaries.add(part.index + part.segment.length)
  const result: number[] = []
  let cursor = 0
  let offset = 0
  for (const part of parts.slice(0, -1)) {
    const length = graphemeParts(part).length
    cursor += length
    offset += part.length
    if (cursor <= 0 || cursor >= total.length || result.at(-1) === cursor) return
    if (!boundaries.has(offset)) return
    result.push(cursor)
  }
  return result
}

export function partsFromCuts(text: string, cuts: number[]) {
  const parts = graphemeParts(text)
  const points = [0, ...cuts, parts.length]
  if (
    cuts.some((cut) => !Number.isSafeInteger(cut) || cut <= 0 || cut >= parts.length) ||
    cuts.some((cut, i) => i > 0 && cut <= cuts[i - 1])
  )
    return
  return points.slice(0, -1).map((from, i) => parts.slice(from, points[i + 1]).join(''))
}

export function localSegmentParts(text: string) {
  if (!text) return []
  return Array.from(words.segment(text), ({ segment }) => segment)
}

export function parseSegmentationJson(raw: string, texts: string[]) {
  const parsed: unknown = JSON.parse(raw)
  const rows = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' && Array.isArray((parsed as { lines?: unknown }).lines)
    ? (parsed as { lines: unknown[] }).lines
    : undefined
  if (!rows || rows.length !== texts.length) throw Error('Segmentation row count does not match lyrics')
  return rows.map((row, index) => {
    if (!Array.isArray(row) || row.some((part) => typeof part !== 'string')) throw Error('Segmentation row is invalid')
    const parts = row as string[]
    if (!segmentCuts(texts[index], parts)) throw Error('Segmentation changed lyric text')
    return parts
  })
}

export type LyricSegmentEntry = {
  line: Line
  index: number
  occurrence: number
  key: string
}

export function lyricSegmentEntries(lines: Line[]) {
  const seen = new Map<string, number>()
  const result: LyricSegmentEntry[] = []
  for (const [index, line] of lines.entries()) {
    if (line.time < 0 || !line.text.trim() || line.kind === 'instrumental') continue
    const base = `${Math.round(line.time * 1000)}:${lyricTextDigest(line.text)}:lead`
    const occurrence = seen.get(base) ?? 0
    seen.set(base, occurrence + 1)
    result.push({ line, index, occurrence, key: `${base}:${occurrence}` })
  }
  return result
}

function sourceRanges(line: Line) {
  let cursor = 0
  return line.words.map((word) => {
    const index = line.text.indexOf(word.text, cursor)
    const from = index < 0 ? cursor : index
    cursor = from + word.text.length
    return { word, from, to: cursor }
  })
}

function linearWords(parts: string[], line: Line, end: number): Word[] {
  const total = Math.max(1, graphemeParts(line.text).length)
  let cursor = 0
  return parts.map((text) => {
    const from = cursor
    cursor += graphemeParts(text).length
    return {
      text,
      startTime: line.time + ((end - line.time) * from) / total,
      endTime: line.time + ((end - line.time) * cursor) / total
    }
  })
}

export function wordsFromCuts(line: Line, cuts: number[], end: number): Word[] | undefined {
  const parts = partsFromCuts(line.text, cuts)
  if (!parts) return
  if (!line.words.length) return linearWords(parts, line, end)
  const ranges = sourceRanges(line)
  const offsets: number[] = [0]
  for (const part of parts) offsets.push(offsets.at(-1)! + part.length)
  const result: Word[] = []
  for (let i = 0; i < parts.length; i++) {
    const from = offsets[i]
    const to = offsets[i + 1]
    const matched = ranges.filter((range) => range.from < to && range.to > from)
    result.push({
      text: parts[i],
      startTime: matched.length ? Math.min(...matched.map(({ word }) => word.startTime)) : line.time,
      endTime: matched.length ? Math.max(...matched.map(({ word }) => word.endTime)) : end
    })
  }
  return result
}

export function applyLyricSegments(lines: Line[], rows: LyricSegmentRow[], duration: number) {
  if (!rows.length) return lines
  const entries = lyricSegmentEntries(lines)
  const byKey = new Map(rows.map((row) => [
    `${row.startMs}:${row.textDigest}:${row.voice}:${row.occurrence}`,
    row
  ]))
  return lines.map((line, index) => {
    const entry = entries.find((item) => item.index === index)
    if (!entry) return line
    const row = byKey.get(`${Math.round(line.time * 1000)}:${lyricTextDigest(line.text)}:lead:${entry.occurrence}`)
    if (!row) return line
    const next = lines.slice(index + 1).find((item) => item.time > line.time)?.time
    const end = line.endTime ?? next ?? duration
    const nextWords = wordsFromCuts(line, row.cuts, Math.max(line.time + 0.01, end))
    return nextWords ? { ...line, words: nextWords } : line
  })
}
