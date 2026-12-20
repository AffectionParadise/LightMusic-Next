import { stamp } from '../../core/neteaseLyrics'
import { decodeSongText } from './lyricEncoding'
import type { LyricsData } from './lyricFormats'

// Happy Player's NetEase export stores each complete track independently.
// In dynamic rows the parenthesis before each word carries its duration.
export function wyTracks(raw: string): LyricsData {
  const tracks = new Map<string, string>()
  for (const m of raw.matchAll(/^wy\.(lrc|dlrc|extra\.lrc)\(([a-z0-9+/=]+)\)/gim))
    tracks.set(m[1].toLowerCase(), decodeSongText(Buffer.from(m[2], 'base64')))
  const offset = raw.match(/^\[offset:\s*[+-]?\d+\]/im)?.[0]
  const dynamic = tracks
    .get('dlrc')
    ?.split(/\r?\n/)
    .map((row) => {
      const header = row.match(/^\[(\d+),(\d+)\]/)
      if (!header) return row
      let elapsed = 0
      const words = row.slice(header[0].length).replace(/\((\d+),(\d+)\)/g, (_, gap, length) => {
        const at = elapsed + Number(gap)
        elapsed = at + Number(length)
        return '<' + at + ',' + length + '>'
      })
      return stamp(Number(header[1])) + words + '\n' + stamp(Number(header[1]) + Number(header[2]))
    })
    .join('\n')
  return {
    lyric: [offset, dynamic || tracks.get('lrc')].filter(Boolean).join('\n'),
    translation: tracks.get('extra.lrc')
  }
}

export function builder(raw: string): LyricsData {
  const plain = raw.match(/^LYRICSV2\r?\n([\s\S]*)$/m)
  if (plain) return { lyric: plain[1] }
  const output: string[] = []
  let start = 0,
    stop = 0,
    content = '',
    active = false
  for (const line of [...raw.split(/\r?\n/), '']) {
    const header = line.match(/^[LCR]\/[A-Za-z]\/(\d+)\/(\d+)(?:\/-?\d+){3}$/)
    if (header || !line.trim()) {
      if (content) output.push(stamp(start) + content, stamp(stop))
      content = ''
      active = !!header
      if (header) {
        start = +header[1] * 10
        stop = +header[2] * 10
      }
    } else if (active) {
      const m = line.match(/^(.*)\/\s*(\d+)\/(\d+)\/\d+$/)
      if (m && m[1])
        content += '<' + (+m[2] * 10 - start) + ',' + Math.max(0, (+m[3] - +m[2]) * 10) + '>' + m[1]
    }
  }
  return { lyric: output.join('\n') }
}

// Only accept uncompressed, clear Song.ini. Audio, images and references
// in the directory are never opened, extracted or played.
export function karaFun(buf: Buffer): LyricsData {
  if (buf.toString('ascii', 0, 4) !== 'KFNB') throw Error('Invalid karaoke container')
  let cursor = 4
  function integer() {
    const value = buf.readUInt32LE(cursor)
    cursor += 4
    return value
  }
  function take(length: number) {
    if (cursor + length > buf.length) throw Error('Truncated karaoke container')
    const bytes = buf.subarray(cursor, cursor + length)
    cursor += length
    return bytes
  }
  for (;;) {
    const key = take(4).toString(),
      type = take(1)[0],
      value = integer()
    if (type === 2) take(value)
    else if (type !== 1) throw Error('Unknown header')
    if (key === 'ENDH') break
  }
  let offset = -1,
    size = 0
  const count = integer()
  if (count > 4096) throw Error('Invalid directory')
  for (let i = 0; i < count; i++) {
    const name = take(integer()).toString().toLowerCase()
    integer()
    const length = integer(),
      pos = integer(),
      stored = integer(),
      flags = integer()
    if (name === 'song.ini' && !flags && stored === length && length <= 4000000) {
      offset = pos
      size = length
    }
  }
  if (offset < 0) throw Error('No readable karaoke lyrics')
  cursor += offset
  const raw = decodeSongText(take(size))
  const lines: string[] = []
  for (const part of raw.split(/^\[[^\]\n]+\]\s*$/gm)) {
    const values = (pattern: RegExp) =>
      [...part.matchAll(pattern)].sort((a, b) => +a[1] - +b[1]).map((v) => v[2].trim())
    const times = values(/^Sync(\d+)=(.*)$/gim).flatMap((v) =>
      v
        .split(',')
        .filter(Boolean)
        .map((t) => Number(t) * 10)
    )
    let index = 0
    for (const text of values(/^Text(\d+)=(.*)$/gim)) {
      if (!text) continue
      const start = times[index]
      let words = ''
      for (const m of text.matchAll(/[^ /]+[ /]*/g)) {
        const at = times[index++],
          end = times[index]
        if (Number.isSafeInteger(at) && at >= 0)
          words += '<' + (at - start) + ',' + (end > at ? end - at : 0) + '>'
        words += m[0].replaceAll('/', '').replaceAll('_', ' ')
      }
      lines.push((Number.isSafeInteger(start) ? stamp(start) : '') + words.trimEnd())
    }
  }
  return { lyric: lines.join('\n') }
}
