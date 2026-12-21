import { load } from 'cheerio'
import type { Line } from '../../core/lyrics'
import { clock, phrase, sec, timeline, words, type Piece } from './importTimeline'
import { tickClock } from './vocalProjects'
import { rhythmicaExport, rhythmicaLine } from './rhythmica'

export function editorProject(buf: Buffer) {
  const count = buf.readUInt32BE(0),
    values = new Map<number, string>()
  if (count > 1024) throw Error('Invalid editor table')
  let pos = 4
  for (let i = 0; i < count; i++) {
    const key = buf.readInt32BE(pos),
      length = buf.readUInt32BE(pos + 4)
    pos += 8
    if (length === 0xffffffff) continue
    if (length % 2 || pos + length > buf.length) throw Error('Invalid editor field')
    if (key === 0 || key === 3 || key === 8)
      values.set(key, new TextDecoder('utf-16be').decode(buf.subarray(pos, pos + length)))
    pos += length
  }
  if (values.get(0) !== 'BONIFACI') throw Error('Invalid editor project')
  const raw =
    values.get(8) ||
    values
      .get(3)
      ?.replace(
        /<(\d+)(?:\|[^>]*)?>/g,
        (_, t) => '[' + Math.floor(+t / 60000) + ':' + ((+t % 60000) / 1000).toFixed(3) + ']'
      )
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&amp;', '&')
  if (!raw) throw Error('No karaoke track')
  return japanese(raw)
}

export function vividLyrics(buf: Buffer) {
  const sync = 16 + buf.readUInt32LE(12)
  if (
    buf.toString('latin1', 0, 4) !== 'VL2\0' ||
    buf.readUInt32LE(4) + 8 !== buf.length ||
    buf.toString('latin1', 8, 12) !== 'TEXT' ||
    buf.toString('latin1', sync, sync + 4) !== 'SYNC' ||
    sync % 4 ||
    buf.readUInt32LE(sync + 4) + sync + 8 !== buf.length ||
    (buf.length - sync - 8) % 16
  )
    throw Error('Invalid VividLyrics')
  const fields = buf.toString('utf16le', 16, sync).split('\0')
  const offset = (Number(fields[4]) || 0) * 10,
    lyrics = fields.slice(8)
  const rows = new Map<number, Piece[]>()
  for (let i = sync + 8; i < buf.length; i += 16) {
    const line = buf.readUInt16LE(i),
      start = buf.readUInt16LE(i + 4),
      end = buf.readUInt16LE(i + 6)
    if (line === 65535 || start === 65535 || buf.readUInt32LE(i + 8) === 0xffffffff) continue
    const src = lyrics[line]
    if (!src || start >= src.length || end < start || (end !== 65535 && end > src.length))
      throw Error('Invalid VL range')
    const r = rows.get(line) ?? []
    r.push({
      start: buf.readUInt32LE(i + 8) * 10 - offset,
      end: buf.readUInt32LE(i + 12) * 10 - offset,
      text: src.slice(start, end)
    })
    rows.set(line, r)
  }
  return words([...rows.values()])
}

function chart(raw: string) {
  const tempo = [...raw.matchAll(/^\s*(\d+)\s*=\s*B\s+(\d+)\s*$/gm)].map((m) => ({
    at: +m[1],
    bpm: +m[2] / 1000
  }))
  const time = tickClock(Number(raw.match(/\bResolution\s*=\s*(\d+)/)?.[1]), tempo)
  const offset = sec(raw.match(/\bOffset\s*=\s*(-?[\d.]+)/)?.[1] ?? 0)
  const groups: Piece[][] = []
  let row: Piece[] = []
  const events = raw.match(/\[Events\]\s*\{([^}]*)\}/i)?.[1] ?? ''
  for (const m of events.matchAll(/^\s*(\d+)\s*=\s*E\s+"(phrase_start|phrase_end|lyric )([^"]*)"/gm)) {
    const start = time(+m[1]) + offset
    if (m[2] === 'lyric ') {
      if (row.length && !row.at(-1)!.text.endsWith('-')) row.at(-1)!.text += ' '
      else if (row.length) row.at(-1)!.text = row.at(-1)!.text.slice(0, -1)
      row.push({ start, text: m[3] })
    } else if (row.length) {
      row.at(-1)!.end = start
      groups.push(row)
      row = []
    }
  }
  return words([...groups, row])
}

function rocksmith(raw: string) {
  const $ = load(raw, { xml: true })
  const rows: Piece[][] = []
  let row: Piece[] = []
  $('vocals > vocal').each((_, el) => {
    const v = $(el),
      start = sec(v.attr('time')),
      end = start + sec(v.attr('length')),
      body = v.attr('lyric') ?? ''
    if (row.length && start - (row.at(-1)!.end ?? 0) > 700) {
      rows.push(row)
      row = []
    }
    if (row.length && !/\s$/.test(row.at(-1)!.text) && !/^\s/.test(body)) {
      const prev = row.at(-1)!
      prev.text = prev.text.endsWith('-') ? prev.text.slice(0, -1) : prev.text + ' '
    }
    row.push({ start, end, text: body.replace(/\+$/, '') })
    if (body.endsWith('+')) {
      rows.push(row)
      row = []
    }
  })
  return words([...rows, row])
}

// SSP writes absolute milliseconds since the last clear, CROW writes
// incremental waits. Neither the mouth animation nor any script is executed.
function sakuraCard(raw: string) {
  const rows: Line[] = []
  for (const source of raw.split('\n')) {
    const head = source.match(/^\[(?:\d+\|)?(\d+):(\d\d)[:.](\d\d)\]/)
    if (!head) continue
    let time = Number(head[1]) * 60000 + Number(head[2]) * 1000 + Number(head[3]) * 10,
      origin = time
    const words: Piece[] = []
    const re = /\\(__?w)\[(clear|\d+)\]|\\(?:[a-zA-Z_!]+\[[^\]\n]*\]|[sw]\d|[01nehqu]|_q|[!-])|([^\\]+)/g
    let cursor = head[0].length
    re.lastIndex = cursor
    for (const m of source.matchAll(re)) {
      if (m.index !== cursor) throw Error('Unsupported Sakura command')
      cursor += m[0].length
      if (m[1]) {
        if (m[2] === 'clear') {
          origin = time
          continue
        }
        const next = (m[1] === '__w' ? origin : time) + Number(m[2])
        if (!Number.isSafeInteger(next) || next < time || next > 604800000)
          throw Error('Invalid Sakura wait')
        time = next
      } else if (m[3]) {
        const prev = words.at(-1)
        if (prev?.start === time) prev.text += m[3]
        else words.push({ start: time, text: m[3] })
      }
    }
    if (cursor !== source.length) throw Error('Truncated Sakura command')
    if (words.length)
      rows.push(phrase(words, words[0].start, time > words.at(-1)!.start ? time : undefined))
  }
  return timeline(rows)
}

function japanese(raw: string) {
  const tag = (s: string) => clock(s.replace(/^(\d+:\d{2}):(\d{2})$/, '$1.$2'))
  const rubies = [
    ...raw.matchAll(/^@Ruby\d+=([^,\n]+),([^,\n]+)(?:,\[?([\d:.]*)\]?)?(?:,\[?([\d:.]*)\]?)?/gim)
  ].map((m) => ({
    base: m[1],
    reading: m[2].replace(/\[[\d:.]+\]/g, ''),
    from: m[3] ? tag(m[3]) : 0,
    until: m[4] ? tag(m[4]) : Infinity
  }))
  if (rubies.length > 2000) throw Error('Too many ruby annotations')
  const lines: Line[] = []
  let budget = 0
  for (const source of raw.split('\n')) {
    if (source.startsWith('@')) continue
    // Kasuga times the base and reading independently. The first time in
    // the reading supplies a missing first base time. Never run card commands.
    const sourceText = source
      .replace(/\\(?:[!_a-zA-Z]+(?:\[[^\]\n]*\]|\d*)|[01])/g, '')
      .replace(/\[\d+\|(\d+:\d\d:\d\d)\]/g, '[$1]')
    const readings: { start: number; end: number; reading: string }[] = []
    const strip = (s: string) => s.replace(/\[[\d:.]+\]/g, '')
    let row = '',
      at = 0,
      position = 0
    for (const m of sourceText.matchAll(
      /\{([^{}|\n]+)\|([^{}|\n]+)\}|(\p{Script=Han}+)\(([\p{Script=Hiragana}\p{Script=Katakana}ー]+)\)/gu
    )) {
      const before = sourceText.slice(at, m.index),
        base = m[1] ?? m[3],
        kana = m[2] ?? m[4]
      const start = position + strip(before).length,
        end = start + strip(base).length
      const first = kana.match(/^\[[\d:.]+\]/)?.[0]
      row += before + ((!base.startsWith('[') && first) || '') + base
      if (end > start && strip(kana)) readings.push({ start, end, reading: strip(kana) })
      at = m.index + m[0].length
      position = end
    }
    row += sourceText.slice(at)
    const tags = [...row.matchAll(/\[(\d+:\d{1,2}[:.]\d{2,3})\]/g)]
    const parts: Piece[] = []
    for (const [i, m] of tags.entries()) {
      const text = row.slice(m.index! + m[0].length, tags[i + 1]?.index)
      if (text) parts.push({ start: tag(m[1]), end: tags[i + 1] ? tag(tags[i + 1][1]) : undefined, text })
    }
    if (!parts.length) continue
    // Untagged opening punctuation or a small kana can precede the first
    // timestamp. The native project groups it with the first timed syllable.
    const prefix = row.slice(0, tags[0].index)
    if (prefix.trim()) parts[0].text = prefix + parts[0].text
    let chars = 0
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]
      if (parts[i + 1]?.start === p.start && parts[i + 1].text === '(' && parts[i + 3]?.text === ')') {
        readings.push({ start: chars, end: chars + p.text.length, reading: parts[i + 2].text })
        p.end = parts[i + 3].end
        parts.splice(i + 1, 3)
      }
      chars += p.text.length
    }
    if (rubies.length) {
      const text = parts.map((p) => p.text).join('')
      if ((budget += rubies.length * text.length) > 20000000) throw Error('Too many ruby matches')
      // The same kanji can change pronunciation within a single physical
      // line. Scope each rule to the start of the matching syllable.
      const starts = new Uint32Array(text.length)
      let index = 0
      for (const p of parts) {
        starts.fill(p.start, index, index + p.text.length)
        index += p.text.length
      }
      for (const r of rubies) {
        for (let i = text.indexOf(r.base); i >= 0; i = text.indexOf(r.base, i + r.base.length)) {
          if (starts[i] >= r.from && starts[i] < r.until)
            readings.push({ start: i, end: i + r.base.length, reading: r.reading })
        }
      }
      readings.sort((a, b) => a.start - b.start)
    }
    lines.push(rhythmicaLine(parts, readings))
  }
  return timeline(lines)
}

// EnCore! CreatePRO's plain ELYR uses one absolute millisecond pair per
// syllable. Both slashes are line markers. Spaces belong to the syllable.
function encoreText(raw: string) {
  const groups: Piece[][] = []
  let row: Piece[] = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    const m = line.match(/^(\d+):(\d+)=([/\\]?)(.*)$/)
    if (!m || /[\x00-\x08\x0b-\x1f]/.test(line)) throw Error('Invalid ELYR text')
    if (m[3] && row.length) {
      groups.push(row)
      row = []
    }
    const start = Number(m[1]),
      end = Number(m[2])
    if (!m[4] || start > end || end > 604800000) throw Error('Invalid ELYR syllable')
    row.push({ start, end, text: m[4] })
  }
  return words([...groups, row])
}

function delimited(raw: string, ext: string) {
  const lines = raw.split('\n').filter((x) => x.trim())
  if (ext === 'kok')
    return words(
      lines.map((line) => {
        const tokens = line.replace(/;$/, '').split(';'),
          parts: Piece[] = []
        if (tokens.length % 2) throw Error('Incomplete KOK')
        for (let i = 0; i < tokens.length; i += 2)
          parts.push({ start: sec(tokens[i + 1].trim()), text: tokens[i] })
        return parts
      })
    )
  if (ext === 'jb') {
    const groups: Piece[][] = []
    let row: Piece[] = []
    for (const line of lines) {
      const m = line.match(/^(?:[A-Ga-g]{1,2}#?[^:]*:(\S+)|-|ENDFILE)\s+[^\d]*([\d.]+)/)
      if (!m) continue
      if (m[1]) row.push({ text: m[1], start: sec(m[2]) })
      else if (row.length) {
        row.at(-1)!.end = sec(m[2])
        groups.push(row)
        row = []
      }
    }
    return words([...groups, row])
  }
  if (
    lines.some((l) => /^\d+\t\d+\ttext\t/.test(l)) &&
    lines.every((l) => /^(?:#|\d+\t\d+\t\w+\t)/.test(l))
  ) {
    return timeline(
      lines.flatMap((l) => {
        const [start, duration, kind, ...body] = l.split('\t')
        return kind === 'text'
          ? [phrase([], Number(start), Number(start) + Number(duration), body.join(' '))]
          : []
      })
    )
  }
  // PowerKaraoke accepts start-only and full timing. A literal line break
  // marker distinguishes these columns from an ordinary numbered text.
  if (lines.some((l) => /\\n$/.test(l)) && lines.every((l) => /^[\d.:]+[ \t]+\S/.test(l))) {
    const full = lines.every((l) => /^[\d.:]+[ \t]+[\d.:]+[ \t]+\S/.test(l))
    const millis = lines.every((l) => /^\d+[ \t]/.test(l) && (!full || /^\d+[ \t]+\d+[ \t]/.test(l)))
    const stamp = (s: string) => (millis ? Number(s) : clock(s))
    const groups: Piece[][] = []
    let row: Piece[] = []
    for (const [index, line] of lines.entries()) {
      const columns = line.split(/[ \t]+/)
      const start = stamp(columns[0]),
        end = full ? stamp(columns[1]) : undefined
      const body = columns.slice(full ? 2 : 1).join(' ')
      const stop = body.endsWith('\\n')
      row.push({
        start,
        end,
        text:
          body.replace(/(?:-|\\n)$/, '') +
          (stop || body.endsWith('-') || index === lines.length - 1 ? '' : ' ')
      })
      if (stop) {
        groups.push(row)
        row = []
      }
    }
    return words([...groups, row])
  }
}

export function karaokeImport(raw: string, ext: string, stepMania = false) {
  if (ext === 'elyr' || (ext === 'txt' && /^\d+:\d+=[/\\]/.test(raw))) return encoreText(raw)
  const exported = rhythmicaExport(raw, ext)
  if (exported) return exported
  if (
    ext === 'chart' ||
    (ext === 'txt' && /^\[Song\]/.test(raw) && raw.includes('[SyncTrack]') && raw.includes('[Events]'))
  )
    return chart(raw)
  if (ext === 'txt' && /^(?:[^;\n]+;\d+[,.]\d+;){1,}[^;\n]+;\d+[,.]\d+;?$/m.test(raw))
    return delimited(raw, 'kok')
  if (ext === 'xml' && /<vocals\b/i.test(raw)) return rocksmith(raw)
  if (
    ['txt', 'lrc', 'kra'].includes(ext) &&
    /^\[(?:\d+\|)?\d+:\d\d[:.]\d\d\][^\n]*\\__?w\[(?:clear|\d+)\]/m.test(raw)
  )
    return sakuraCard(raw)
  if (ext === 'xml' && /<lyrics>\s*<show>/i.test(raw)) {
    const $ = load(raw, { xml: true })
    return timeline(
      $('lyrics > show')
        .toArray()
        .map((el) => {
          const t = $(el).next('text')
          return phrase([], Number($(el).text()), Number(t.next('remove').text()), t.text())
        })
    )
  }
  if (
    ext === 'kra' ||
    (['lrc', 'txt'].includes(ext) &&
      (/^@Ruby\d+=/im.test(raw) ||
        /^\[\d+\|\d+:\d\d:\d\d\]/m.test(raw) ||
        /\{[^{}|\n]+\|\[\d+:\d\d[:.]\d{2,3}\]/.test(raw) ||
        /\[\d+:\d\d:\d\d\][^\n]+\[\d+:\d\d:\d\d\]/.test(raw)))
  ) {
    if (raw.includes('\0') || raw.startsWith('PK\x03\x04')) throw Error('Invalid karaoke text')
    return japanese(raw)
  }
  if (ext === 'txt' || ext === 'kok' || ext === 'jb') return delimited(raw, ext)
  if (ext === 'lrc' && (stepMania || /^\[colou?r:/im.test(raw))) {
    const lines = [...raw.matchAll(/^\[([\d:.]+)\](.+)$/gm)]
    if (lines.length && lines.every((m) => !/\[[\d:.]+\]|<[\d:.]+>/.test(m[2])))
      return timeline(
        lines.map((m) => ({
          ...phrase([], clock(m[1]), undefined, m[2]),
          text: m[2].replaceAll('|', '\n')
        }))
      )
  }
}
