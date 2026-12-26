import type { Line } from './lyrics'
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
    if (!Number.isFinite(line.time) || line.time < 0 || !line.text.trim() || line.kind === 'instrumental') continue
    const base = `${Math.round(line.time * 1000)}:${lyricTextDigest(line.text)}:lead`
    const occurrence = seen.get(base) ?? 0
    seen.set(base, occurrence + 1)
    result.push({ line, index, occurrence, key: `${base}:${occurrence}` })
  }
  return result
}

export function segmentationRows(entries: LyricSegmentEntry[], parts: string[][], source: LyricSegmentRow['source']) {
  if (!entries.length || entries.length !== parts.length) return
  const rows: LyricSegmentRow[] = []
  for (const [i, { line, occurrence }] of entries.entries()) {
    const cuts = segmentCuts(line.text, parts[i])
    if (!cuts) return
    rows.push({ startMs: Math.round(line.time * 1000), textDigest: lyricTextDigest(line.text), occurrence, voice: 'lead', cuts, source })
  }
  return rows
}

export function segmentRowKey(row: LyricSegmentRow) {
  return `${row.startMs}:${row.textDigest}:${row.voice}:${row.occurrence}`
}

// Folia reads wordSegments for layout. The source syllables and their timings stay intact.
export function applyLyricSegments(lines: Line[], rows: LyricSegmentRow[]) {
  if (!rows.length) return lines
  const byKey = new Map(rows.map((row) => [segmentRowKey(row), row]))
  const result = lines.slice()
  for (const { line, key, index } of lyricSegmentEntries(lines)) {
    const row = byKey.get(key)
    const wordSegments = row && partsFromCuts(line.text, row.cuts)
    if (wordSegments) result[index] = { ...line, wordSegments }
  }
  return result
}
