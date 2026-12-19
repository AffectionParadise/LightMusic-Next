import type { LyricFormat } from '../../shared/lyricFiles'
import type { LyricsData } from './lyricFormats'
import { musicNotation } from './amllLyrics'
import { decodeLyrics } from './localLyrics'

export type LyricAsset = { format: LyricFormat; bytes: Buffer }
export type SourceLyrics = LyricsData & {
  native: LyricAsset
  tracks: Partial<Record<'trans' | 'roma', LyricAsset>>
}

// Some services supply a string with no file name, or return plain LRC on a
// karaoke endpoint. Never derive a path or extension from a remote file name.
export function textFormat(text: string): LyricFormat {
  const head = text.trimStart()
  if (/<(?:tt:)?tt[\s>]/i.test(head)) return 'ttml'
  const notation = musicNotation(head)
  if (notation) return notation
  if (head.startsWith('[') && /^\[\s*\{/.test(head) && head.includes('"words"')) return 'json'
  if (/LyricContent\s*=/.test(head)) return 'qrc'
  if (/^\[kuwo:|<\d+,-\d+>/m.test(head)) return 'lrcx'
  if (/^\[\d+,\d+\]/m.test(head)) {
    if (/<-?\d+,-?\d+,\d+>/.test(head)) return 'krc'
    if (/\(\d+,\d+,\d+\)/.test(head)) return 'yrc'
    if (/\(\d+,\d+\)/.test(head)) return 'qrc'
    return 'krc'
  }
  if (/^WEBVTT\b/.test(head)) return 'vtt'
  if (/^\d+:\d\d:\d\d[,.]\d+\s+-->/m.test(head)) return 'srt'
  if (/^\[Script Info\]/i.test(head)) return 'ass'
  if (/^\s*\[\d+:\d+/m.test(head)) return 'lrc'
  if (head.startsWith('{')) return 'json'
  return 'txt'
}

async function unpack(raw: string | Buffer, type?: LyricFormat) {
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
  const header = bytes.toString('ascii', 0, 10).toLowerCase()
  const format =
    type ??
    (header.startsWith('krc1')
      ? 'krc'
      : header === 'tp=content'
        ? 'lrcx'
        : textFormat(bytes.toString('utf8')))
  if (/^\s*<(?:!doctype|html|body|script|head|error)\b/i.test(bytes.toString('utf8')))
    throw Error('Not lyrics')
  const parsed = await decodeLyrics(bytes, format)
  return { parsed, file: { format, bytes } }
}

// The main process keeps the provider payload separate from the playback
// clock. Both live playback and reimport use the very same file decoder.
export async function sourceLyrics(
  raw: string | Buffer,
  format?: LyricFormat,
  translation?: string,
  roman?: string
): Promise<SourceLyrics> {
  const { parsed, file } = await unpack(raw, format)
  const result: SourceLyrics = { ...parsed, native: file, format: file.format, tracks: {} }
  if (typeof raw === 'string') result.sourceText ??= raw
  for (const [key, suffix, data] of [
    ['translation', 'trans', translation],
    ['roman', 'roma', roman]
  ] as const) {
    if (!data?.trim() || result[key]) continue
    const aux = await unpack(data).catch(() => undefined)
    if (!aux) continue
    result[key] = aux.parsed.lyric
    result.tracks[suffix] = aux.file
  }
  return result
}
