import type { Furigana, Line } from '../../core/lyrics'
import { arrangeVoices } from '../../core/lyrics'
import { phrase, timeline, type Piece } from './importTimeline'

// The two Legacy examples bundled with AI Karaoke CD+G Creator use the
// version 11 character table. Only consume that table. The following region
// contains unrelated paths, artwork, layout and audio settings.
export function powerKaraoke(buf: Buffer) {
  const count = buf.readUInt32LE(4)
  if (buf.readUInt32LE(0) !== 11 || !count || count > 100000 || count * 26 + 8 > buf.length)
    throw Error('Unsupported PowerKaraoke table')
  let p = 8,
    previous = -1
  const rows: Line[] = []
  let parts: Piece[] = [],
    pending = false
  function flush() {
    if (!parts.length) return
    parts.at(-1)!.text = parts.at(-1)!.text.trimEnd()
    if (parts.some((t) => t.text.trim())) rows.push(phrase(parts))
    parts = []
    pending = false
  }
  for (let i = 0; i < count; i++) {
    const marker = buf.readUInt32LE(p),
      hasClock = buf.readUInt32LE(p + 5)
    if (marker > 0x1ff || buf[p + 4] !== 0 || hasClock > 1) throw Error('Invalid character record')
    p += 9
    let time: number | undefined,
      end = false
    if (hasClock) {
      time = Math.round(buf.readDoubleLE(p) * 1000)
      const type = buf.readUInt32LE(p + 8)
      if (type > 1 || !Number.isSafeInteger(time) || time < 0 || time < previous || time > 604800000)
        throw Error('Invalid PowerKaraoke clock')
      previous = time
      end = type === 1
      p += 12
    }
    const event = buf.readUInt32LE(p)
    if (event > 1 || Boolean(marker & 256) !== Boolean(event)) throw Error('Unsupported PowerKaraoke event')
    // An optional fixed-size presentation event precedes the Unicode field.
    p += 4 + event * 1044
    const char = buf.readUInt32LE(p),
      breakPage = buf.readUInt32LE(p + 4),
      bytes = buf.readUInt8(p + 8)
    p += 9 + bytes
    if (char > 0xffff || breakPage > 1 || buf.readUInt32LE(p) !== 3)
      throw Error('Invalid PowerKaraoke character')
    p += 4
    const last = parts.at(-1)
    if (end && last) last.end = time
    // Generated display wraps can fall inside a word. Only authored breaks end a line.
    if (breakPage) continue
    if (char === 10 || char === 13) {
      pending = true
      continue
    }
    if (event || char < 32) continue
    if (pending) flush()
    if (!end && time != null) parts.push({ start: time, text: '' })
    if (parts.length) parts.at(-1)!.text += String.fromCharCode(char)
    else if (char !== 32) throw Error('Unpositioned PowerKaraoke lyric')
  }
  flush()
  return timeline(rows)
}

// RhythmicaLyrics 6.4 saves HSPDA variables in a directory followed by
// storage blocks. Read only three required arrays and the optional readings.
// The PVal pointer fields, Sakura commands and media references are inert.
function variables(b: Buffer) {
  if (b.toString('latin1', 0, 4) !== 'hspv' || b.readUInt32LE(4) !== 0x1000)
    throw Error('Invalid RLF header')
  const count = b.readUInt32LE(8),
    start = b.readUInt32LE(12),
    stride = (start - 16) / count
  if (count < 3 || count > 128 || start >= b.length || stride !== 64)
    throw Error('Unsupported RLF directory')
  const map = new Map<string, { cols: number; rows: number; kind: number; bytes: Buffer }>()
  const order = ['mojitan', 'mojisu', 't_jikan', 't_kazu', 'mojitan_width', 'sakura_timetag', 'sakura_yomi']
  for (let i = 0; i < count; i++) {
    const off = 16 + stride * i
    const name = start + b.readUInt32LE(off),
      from = start + b.readUInt32LE(off + 4)
    const to = i + 1 < count ? start + b.readUInt32LE(off + stride) : b.length
    if (name >= from || from - name > 128 || from >= to || to > b.length || b[from - 1] !== 0)
      throw Error('Invalid RLF offsets')
    let key = b.toString('latin1', name, from - 1).toLowerCase()
    if (/^var#\d+$/.test(key) && count === 26 && i < order.length) key = order[i]
    if (!['mojitan', 'mojisu', 't_jikan', 'sakura_yomi'].includes(key)) continue
    const kind = b.readUInt16LE(off + 16),
      cols = b.readUInt32LE(off + 24),
      rows = b.readUInt32LE(off + 28) || 1
    const cells = cols * rows
    if (
      map.has(key) ||
      !cols ||
      cells > 500000 ||
      b.readUInt32LE(off + 32) ||
      b.readUInt32LE(off + 36) ||
      cells * 4 !== b.readUInt32LE(off + 40) ||
      b.readUInt32LE(off + 12) !== 0
    )
      throw Error('Invalid RLF dimensions')
    map.set(key, { cols, rows, kind, bytes: b.subarray(from, to) })
  }
  return map
}

function rlfText(bytes: Buffer, count: number) {
  const out: string[] = []
  const sjis = new TextDecoder('shift_jis', { fatal: true })
  let i = 0
  for (let n = 0; n < count; n++) {
    if (bytes.readUInt32LE(i) !== 0x55aa0000) throw Error('Invalid RLF string block')
    const length = bytes.readUInt32LE(i + 4)
    i += 8
    if (!length || length > 65536 || i + length > bytes.length) throw Error('Invalid RLF string length')
    const block = bytes.subarray(i, i + length)
    const stop = block.indexOf(0)
    if (stop < 0) throw Error('Unterminated RLF string')
    const value = sjis
      .decode(block.subarray(0, stop))
      .replace(
        /\x11\$([a-f0-9]{4})([a-f0-9]{4})?/gi,
        (_, a, c) => String.fromCharCode(parseInt(a, 16)) + (c ? String.fromCharCode(parseInt(c, 16)) : '')
      )
      .replace(/\x1a/g, '')
    if (/[\x00-\x09\x0b\x0c\x0e-\x1f]/.test(value) || /\p{Surrogate}/u.test(value))
      throw Error('Invalid RLF character')
    out.push(value)
    i += length
  }
  if (i !== bytes.length) throw Error('Unexpected RLF string data')
  return out
}

export function rhythmica(b: Buffer) {
  const fields = variables(b),
    chars = fields.get('mojitan'),
    lens = fields.get('mojisu'),
    clocks = fields.get('t_jikan'),
    kana = fields.get('sakura_yomi')
  if (
    chars?.kind !== 2 ||
    lens?.kind !== 4 ||
    clocks?.kind !== 4 ||
    lens.rows !== 1 ||
    lens.cols > chars.cols ||
    lens.cols > clocks.rows ||
    lens.bytes.length !== lens.cols * 4 ||
    clocks.bytes.length !== clocks.rows * clocks.cols * 4 ||
    (kana && kana.kind !== 2)
  )
    throw Error('Missing or incompatible RLF arrays')
  const text = rlfText(chars.bytes, chars.cols * chars.rows)
  const readings = kana && rlfText(kana.bytes, kana.cols * kana.rows)
  const rows: Line[] = []
  for (let y = 0; y < lens.cols; y++) {
    const length = lens.bytes.readUInt32LE(y * 4)
    if (!length) continue
    if (length > chars.rows || length >= clocks.cols) throw Error('Invalid RLF line width')
    let body = '',
      until: number | undefined,
      reading = '',
      rubyStart = 0
    const ruby: Furigana[] = [],
      parts: Piece[] = []
    for (let x = 0; x <= length; x++) {
      // The character array has lines on axis 1. Timing and kana use axis 2.
      const raw = clocks.bytes.readInt32LE(4 * (y * clocks.cols + x))
      if (raw < 0) throw Error('Invalid RLF time')
      const stamp = raw === 1 ? 0 : raw * 10
      const word = x < length ? text[x * chars.cols + y] : ''
      if (!word || /^[\r\n]+$/.test(word)) {
        if (raw && parts.length) until = stamp
        continue
      }
      if (raw) {
        if (until != null && parts.length) parts.at(-1)!.end = until
        until = undefined
        parts.push({ start: stamp, text: parts.length ? '' : body })
      }
      if (parts.length) parts.at(-1)!.text += word
      const hint = kana && readings && x < kana.cols && y < kana.rows ? readings[y * kana.cols + x] : ''
      if (!reading) rubyStart = body.length
      body += word
      reading += hint.replace(/＋$/, '')
      if (!hint.endsWith('＋') && reading) {
        ruby.push({ start: rubyStart, end: body.length, reading })
        reading = ''
      }
    }
    if (!body.trim()) continue
    const line: Line = parts.length
      ? phrase(parts, parts[0].start, until)
      : { text: body, time: -1, words: [] }
    if (ruby.length) line.furigana = ruby
    rows.push(line)
  }
  if (!rows.length) throw Error('Empty RLF')
  const voices = arrangeVoices(rows)
  if (voices[0].time < 0) return { lyric: rows.map((r) => r.text).join('\n'), voices }
  return timeline(voices)
}
