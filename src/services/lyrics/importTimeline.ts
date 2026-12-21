import { stamp } from '../../core/neteaseLyrics'
import { timedPart, type Line } from '../../core/lyrics'
import { cleanText } from './structuredLyrics'
import type { LyricsData } from './lyricFormats'

export type Piece = { start: number; end?: number; text: string }
export type RecordValue = Record<string, unknown>
export const record = (v: unknown): RecordValue =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as RecordValue) : {}
export const number = (v: unknown) =>
  typeof v === 'number' || (typeof v === 'string' && /^-?\d+(?:[.,]\d+)?$/.test(v))
    ? Number(String(v).replace(',', '.'))
    : NaN
export const sec = (v: unknown) => Math.round(1000 * number(v))
export const clock = (s: string) =>
  /^(?:\d+:){0,2}\d+(?:[.,]\d+)?$/.test(s)
    ? Math.round(s.split(':').reduce((sum, x) => sum * 60 + number(x), 0) * 1000)
    : NaN
const valid = (ms: number) => Number.isSafeInteger(ms) && ms >= 0 && ms <= 604800000

// Importers work in absolute milliseconds. Encode the same clock for local
// persistence and for the independent voices consumed by the player.
export function phrase(parts: Piece[], from = parts[0]?.start, to = parts.at(-1)?.end, text = ''): Line {
  let body = '',
    last = -1
  if (!valid(from)) throw Error('Invalid lyric start')
  for (const [i, p] of parts.entries()) {
    const end = p.end ?? parts[i + 1]?.start ?? to ?? p.start
    if (!valid(p.start) || !valid(end) || p.start < from || p.start < last || end < p.start)
      throw Error('Invalid word clock')
    last = p.start
    body += '<' + (p.start - from) + ',' + (end - p.start) + '>' + cleanText(p.text)
  }
  if (to != null && (!valid(to) || to < from || last > to)) throw Error('Invalid lyric end')
  const line = timedPart(from, to ?? NaN, body || cleanText(text))
  if (text && body && text.replace(/\s/g, '') === line.text.replace(/\s/g, '')) line.text = cleanText(text)
  return line
}

export function timeline(rows: Line[]): LyricsData {
  const voices = rows.filter((l) => l.text.trim()).sort((a, b) => a.time - b.time)
  if (!voices.length || voices.length > 50000) throw Error('Missing or oversized vocal track')
  let size = 0
  const lyric = voices
    .map((l) => {
      const start = Math.round(l.time * 1000)
      const content =
        l.words
          .map(
            (w) =>
              '<' +
              (Math.round(w.startTime * 1000) - start) +
              ',' +
              (Math.round(w.endTime * 1000) - Math.round(w.startTime * 1000)) +
              '>' +
              w.text
          )
          .join('') || l.text
      if ((size += content.length) > 4_000_000) throw Error('Oversized lyrics')
      return stamp(start) + content + (l.endTime ? '\n' + stamp(Math.round(l.endTime * 1000)) : '')
    })
    .join('\n')
  return { lyric, voices }
}

export function words(lines: Piece[][]) {
  return timeline(lines.filter((a) => a.length).map((p) => phrase(p)))
}
