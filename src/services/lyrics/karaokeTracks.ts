import { inflateSync } from 'node:zlib'
import { lstat, readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { decodeSongText } from './lyricEncoding'
import { words, sec, type Piece } from './importTimeline'

export async function sibling(file: string, ext: string, signal?: AbortSignal) {
  const stem = file.slice(0, -extname(file).length) + '.'
  for (const suffix of new Set(
    process.platform === 'win32' ? [ext] : [ext, ext.toLowerCase(), ext.toUpperCase()]
  )) {
    signal?.throwIfAborted()
    const path = stem + suffix
    const info = await lstat(path).catch(() => null)
    if (!info?.isFile() || info.size > 4000000) continue
    const buf = await readFile(path, { signal })
    if (buf.length <= 4000000) return buf
  }
}

export function jamendo(csv: string, txt?: Buffer) {
  if (!txt) throw Error('Missing word list')
  const list = decodeSongText(txt).trim().split(/\r?\n/),
    rows = csv.trim().split(/\r?\n/).slice(1)
  if (list.length !== rows.length || list.length > 50000) throw Error('Unpaired timestamps')
  const groups: Piece[][] = []
  let line: Piece[] = []
  for (const [i, s] of rows.entries()) {
    const [a, b, last] = s.split(','),
      stop = last?.toLowerCase() !== 'nan'
    if (!list[i].trim() || !last || (stop && sec(last) !== sec(b))) throw Error('Invalid word boundary')
    line.push({ start: sec(a), end: sec(b), text: list[i].trim() + (stop ? '' : ' ') })
    if (stop) {
      groups.push(line)
      line = []
    }
  }
  if (line.length) throw Error('Incomplete final word group')
  return words(groups)
}

export type Ncn = { lyrics: Buffer; cursor: Buffer }
export function ncn({ lyrics, cursor }: Ncn, tick: (pos: number) => number, ppq: number) {
  let raw = lyrics.toString('utf8')
  if (raw.includes('\ufffd')) raw = new TextDecoder('windows-874').decode(lyrics)
  const groups: Piece[][] = []
  let pos = 0
  function next() {
    const value = cursor.readUInt16LE(pos)
    pos += 2
    return tick((value * ppq) / 24)
  }
  for (const s of raw.split(/\r?\n/).slice(4)) {
    if (!s) continue
    const line: Piece[] = []
    const boundary = next()
    if (groups.length) groups.at(-1)!.at(-1)!.end = boundary
    for (const c of s) {
      const start = next()
      if (/\p{Mark}/u.test(c) && line.length) line.at(-1)!.text += c
      else line.push({ start, text: c })
    }
    groups.push(line)
  }
  if (cursor.length % 2 || pos > cursor.length || cursor.length - pos > 2)
    throw Error('NCN cursor mismatch')
  if (pos < cursor.length && groups.length) groups.at(-1)!.at(-1)!.end = next()
  return words(groups)
}

// SFDS stores the three NCN components in separately bounded deflate streams.
export function emk(buf: Buffer) {
  if (buf.toString('ascii', 0, 5) !== '.SFDS') throw Error('Unknown EMK')
  let pos = Number(buf.readBigUInt64LE(34))
  const end = Number(buf.readBigUInt64LE(42))
  if (pos < 50 || end > buf.length) throw Error('Invalid EMK table')
  function tag() {
    const id = buf.readUInt8(pos++)
    if (id === 6) {
      const size = buf.readUInt8(pos++)
      pos += size
      return buf.toString('utf8', pos - size, pos)
    }
    if (id < 2 || id > 4) throw Error('Invalid tag')
    const size = 1 << (id - 2)
    pos += size
    return buf.readUIntLE(pos - size, size)
  }
  const files = new Map<string, Buffer>()
  let limit = 4000000,
    count = 0
  while (pos < end) {
    if (++count > 128 || buf.toString('ascii', pos, pos + 4) !== 'SFDS') throw Error('Invalid EMK header')
    pos += 4
    const key = String(tag()),
      size = Number(tag())
    tag()
    const from = Number(tag()),
      to = Number(tag())
    tag()
    tag()
    pos += 16
    tag()
    tag()
    if (pos > end) throw Error('Truncated EMK table')
    if (!['MIDI_DATA', 'LYRIC_DATA', 'CURSOR_DATA'].includes(key)) continue
    if (files.has(key) || !(size > 0 && size <= limit && from >= 0 && to > from && to <= buf.length))
      throw Error('Invalid EMK item')
    const data = inflateSync(buf.subarray(from, to), { maxOutputLength: size })
    if (data.length !== size) throw Error('Truncated EMK')
    limit -= size
    files.set(key, data)
  }
  if (files.size !== 3) throw Error('Incomplete EMK')
  return {
    midi: files.get('MIDI_DATA')!,
    lyrics: files.get('LYRIC_DATA')!,
    cursor: files.get('CURSOR_DATA')!
  }
}

export type GameTrack = {
  name: string
  notes: { start: number; end: number; pitch: number }[]
  lyrics: { tick: number; text: string }[]
}
export function gameVocals(tracks: GameTrack[], time: (tick: number) => number, rhythm?: string) {
  const id = rhythm?.match(/^midi\s*=\s*([GBRD])([1-4])\s*$/im)
  const groups: Piece[][] = []
  for (const tr of tracks) {
    if (id) {
      const type = ({ G: 'GUITAR', B: 'BASS', R: 'RHYTHM', D: 'DRUMS' } as Record<string, string>)[
        id[1].toUpperCase()
      ]
      if (tr.name !== 'PART ' + type) continue
      const base = 60 + (Number(id[2]) - 1) * 12
      const notes = tr.notes.filter((n) => n.pitch >= base && n.pitch < base + 5)
      let i = 0,
        row: Piece[] = []
      for (const l of rhythm!.split(/\r?\n/)) {
        if (l.startsWith('-')) {
          groups.push(row)
          row = []
          continue
        }
        const m = l.match(/^(?:#|\d+|[A-G][#b]?-?\d+)\s+(.+)$/i)
        if (!m) continue
        const n = notes[i++]
        if (!n) throw Error('Vocal rhythm mismatch')
        row.push({ start: time(n.start), end: time(n.end), text: m[1] })
      }
      if (i !== notes.length) throw Error('Vocal rhythm mismatch')
      groups.push(row)
    } else if (/^(?:PART VOCALS|HARM[123])$/.test(tr.name)) {
      const byTick = new Map(
        tr.notes.filter((n) => n.pitch >= 36 && n.pitch <= 84).map((n) => [n.start, n])
      )
      const markers = tr.notes.filter((n) => n.pitch === 105 || n.pitch === 106)
      let row: Piece[] = [],
        m = 0,
        join = true
      for (const e of tr.lyrics) {
        if (/^\[/.test(e.text)) continue
        while (m < markers.length && markers[m].end <= e.tick) {
          m++
          if (row.length) groups.push(row)
          row = []
          join = true
        }
        const note = byTick.get(e.tick)
        if (!note) continue
        const end = time(note.end)
        if (e.text === '+' && row.length) {
          row.at(-1)!.end = end
          continue
        }
        if (!join && row.length) row.at(-1)!.text += ' '
        join = e.text.endsWith('-')
        row.push({ text: e.text.replace(/[-#^]+$/, ''), start: time(e.tick), end })
      }
      groups.push(row)
    }
  }
  if (groups.some((g) => g.length)) return words(groups)
  if (id) throw Error('No matching Vocal Rhythm track')
}
