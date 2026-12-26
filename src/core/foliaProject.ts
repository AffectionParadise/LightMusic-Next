import { timeline } from './lyrics'
import { segmentCuts, type LyricSegmentEntry } from './lyricSegmentation'

export const foliaProjectLimit = 2 * 1024 * 1024

export function foliaProject(entries: LyricSegmentEntry[], lines: string[][], duration: number) {
  if (!entries.length || entries.length !== lines.length || entries.some(({ line }, i) => !segmentCuts(line.text, lines[i])))
    throw Error('Invalid lyric boundaries')
  const originals = entries.map(({ line }, i) => ({ ...line, wordSegments: lines[i] }))
  const lyrics = timeline(originals, duration, true, true)
  // Display interpolation is not original timing data.
  lyrics.lines.forEach((line, i) => { line.words = originals[i].words })
  const text = JSON.stringify({
    format: 'folia-lyricdata', version: 1, exportedAt: new Date().toISOString(), song: {}, lyrics
  })
  if (new TextEncoder().encode(text).length > foliaProjectLimit) throw Error('Project too large')
  return text
}

export function projectParts(text: string, entries: LyricSegmentEntry[]) {
  const doc = JSON.parse(text.replace(/^\uFEFF/, ''))
  const lines = doc?.lyrics?.lines
  if (doc?.format !== 'folia-lyricdata' || doc.version !== 1 || !Array.isArray(lines) ||
      !entries.length || lines.length !== entries.length) throw Error('Invalid project')
  return entries.map(({ line }, index) => {
    const row = lines[index]
    if (row?.fullText !== line.text || !Number.isFinite(row.startTime) ||
        Math.round(row.startTime * 1000) !== Math.round(line.time * 1000) ||
        !Array.isArray(row.wordSegments) || !row.wordSegments.every((x: unknown) => typeof x === 'string') ||
        !segmentCuts(line.text, row.wordSegments)) throw Error('Project mismatch')
    return row.wordSegments as string[]
  })
}

// Partial recovery is opt-in. Never shift indices to guess which line the model skipped.
export function recoverSegmentRows(raw: string, texts: string[]) {
  const parsed = JSON.parse(raw)
  const rows = Array.isArray(parsed) ? parsed : parsed?.lines
  if (!Array.isArray(rows) || rows.length !== texts.length) throw Error('Invalid line count')
  return texts.map((text, i) => {
    const parts = rows[i]
    return Array.isArray(parts) && parts.every((part) => typeof part === 'string') && segmentCuts(text, parts)
      ? parts as string[] : undefined
  })
}
