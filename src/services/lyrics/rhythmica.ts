import { load } from 'cheerio'
import JSON5 from 'json5'
import { arrangeVoices, type Furigana, type Line } from '../../core/lyrics'
import { clock, phrase, timeline, type Piece } from './importTimeline'

// A separately timed space closes the lead, followed by an overlapping
// parenthesized response. Only split when both delimiters are timed tokens.
// Other clock reversals still fail the normal phrase checks.
export function rhythmicaLine(parts: Piece[], notes: Furigana[]): Line {
  const at = parts.findIndex(
    (p, i) =>
      i >= 2 &&
      (p.text === '(' || p.text === '（') &&
      !parts[i - 1].text.trim() &&
      p.start < parts[i - 1].start
  )
  const close = parts.at(-1)!
  if (at >= 2 && at + 2 < parts.length && close.text === (parts[at].text === '(' ? ')' : '）')) {
    const lead = phrase(parts.slice(0, at - 1), parts[0].start, parts[at - 1].start)
    const response = phrase(parts.slice(at + 1, -1), parts[at].start, close.start)
    const offset = lead.text.length + parts[at - 1].text.length + parts[at].text.length
    for (const note of notes) {
      if (note.end <= lead.text.length) (lead.furigana ??= []).push(note)
      else if (note.start >= offset && note.end <= offset + response.text.length)
        (response.furigana ??= []).push({ ...note, start: note.start - offset, end: note.end - offset })
    }
    lead.backing = [response]
    return lead
  }
  const line = phrase(parts)
  if (notes.length) line.furigana = notes
  return line
}

export interface RhythmicaCell {
  text: string
  start?: number
  end?: number
  ruby?: string
}

// Binary projects and the editor's grid export use an empty timed cell
// for a word end. Do not extend a syllable across that silence.
export function appendCells(rows: Line[], cells: RhythmicaCell[]) {
  let body = '',
    reading = '',
    rubyStart = 0
  const ruby: Furigana[] = [],
    parts: Piece[] = []
  for (const { text, start, end, ruby: hint = '' } of cells) {
    if (!text || /^[\r\n]+$/.test(text)) {
      const last = parts.at(-1)
      if (start != null && last && last.end == null) last.end = start
      continue
    }
    if (start != null) parts.push({ start, end, text: parts.length ? '' : body })
    if (parts.length) parts.at(-1)!.text += text
    if (!reading) rubyStart = body.length
    body += text
    reading += hint.replace(/＋$/, '')
    if (!hint.endsWith('＋') && reading) {
      ruby.push({ start: rubyStart, end: body.length, reading })
      reading = ''
    }
  }
  if (!body.trim()) return
  if (parts.length) rows.push(rhythmicaLine(parts, ruby))
  else rows.push({ text: body, time: -1, words: [], ...(ruby.length && { furigana: ruby }) })
}

export function rhythmicaTrack(rows: Line[]) {
  if (!rows.length || rows.length > 50000) throw Error('Invalid karaoke track')
  const voices = arrangeVoices(rows)
  if (voices[0].time < 0) return { lyric: rows.map((r) => r.text).join('\n'), voices }
  return timeline(voices)
}

function grid(raw: string) {
  const $ = load(raw, { xml: true })
  const rows: Line[] = []
  $('RLDATA > GYO').each((_, row) => {
    const cells: RhythmicaCell[] = []
    $(row)
      .children('RETSU')
      .each((_, node) => {
        const get = (key: string) => $(node).children(key).first().text()
        const time = get('timetag').trim(),
          word = get('word')
        const match = time.match(/^\[(\d+:[0-5]\d)[:.](\d\d)\]$/)
        if (time && !match) throw Error('Invalid RLDATA time')
        cells.push({
          text: word === 'nil' || word === '\\n' ? '' : word,
          ruby: get('ruby'),
          start: match ? clock(match[1] + '.' + match[2]) : undefined
        })
      })
    appendCells(rows, cells)
  })
  return rhythmicaTrack(rows)
}

function jsonTrack(raw: string) {
  // The published JSON extension writes trailing commas on both arrays.
  const data: unknown = JSON5.parse(raw)
  if (!Array.isArray(data) || data.length > 50000) throw Error('Invalid RhythmicaLyrics JSON')
  const rows: Line[] = []
  for (const entry of data) {
    if (!Array.isArray(entry?.line)) throw Error('Invalid lyric line')
    const cells = entry.line.map((part: Record<string, unknown>) => {
      const { start, end, text, ruby } = part
      if (
        typeof start !== 'number' ||
        typeof end !== 'number' ||
        typeof text !== 'string' ||
        typeof ruby !== 'string' ||
        !(start >= 0 && end >= start && end <= 604800)
      )
        throw Error('Invalid lyric cell')
      return { text, ruby, start: Math.round(start * 1000), end: Math.round(end * 1000) }
    })
    appendCells(rows, cells)
  }
  return rhythmicaTrack(rows)
}

function frames(value: string) {
  const match = value.match(/^(\d+):([0-5]\d):(\d\d)$/)
  // The official Rec example contains 00:41:60, equivalent to 00:42:00.
  if (!match || Number(match[3]) > 60) throw Error('Invalid JoyHack time')
  return (Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])
}

function joyHack(raw: string) {
  const rows: Line[] = []
  const fix = raw.match(/^<timeCodeFix>([+-]?)([^\n]*)/im)
  const offset = fix?.[2] ? frames(fix[2].trim()) * (fix[1] === '-' ? -1 : 1) : 0
  for (const row of raw.split('\n')) {
    const boundary = row.indexOf('\t<time>')
    if (boundary < 1 || row.startsWith('<clear>')) continue
    const tokens = row.slice(0, boundary).split('\t')
    const marks = row.slice(boundary + 7).split('\t')
    if (marks.length > tokens.length + 1) throw Error('Invalid JoyHack columns')
    const cells: RhythmicaCell[] = []
    for (let i = 0; i <= tokens.length; i++) {
      const time = marks[i]?.trim()
      const [text, ruby] = (tokens[i] ?? '').split(/<(?!ruby>)[^<>]+>/i, 1)[0].split(/<ruby>/i)
      const start = time ? Math.max(0, Math.round(((frames(time) + offset) * 1000) / 60)) : undefined
      cells.push({ text, ruby, start })
    }
    appendCells(rows, cells)
  }
  return rhythmicaTrack(rows)
}

function rubyHtml(raw: string) {
  const $ = load(raw)
  $('script,style,template,rp').remove()
  const rows: Line[] = []
  $('body > div > p').each((_, node) => {
    const cells: RhythmicaCell[] = []
    $(node)
      .contents()
      .each((_, el) => {
        const ruby = $(el).children('rt').remove().text()
        cells.push({ text: $(el).text(), ruby })
      })
    appendCells(rows, cells)
  })
  return rhythmicaTrack(rows)
}

export function rhythmicaExport(raw: string, ext: string) {
  if ((ext === 'xml' || ext === 'txt') && /^(?:<\?xml[^>]*>\s*)?<RLDATA>/.test(raw)) return grid(raw)
  if ((ext === 'json' || ext === 'txt') && /^\[\s*\{\s*"line"\s*:\s*\[/.test(raw) && /"ruby"\s*:/.test(raw))
    return jsonTrack(raw)
  if (ext === 'txt' && /^<version>2\.\d+\.\d+\s*$/im.test(raw) && raw.includes('\t<time>'))
    return joyHack(raw)
  if (
    (ext === 'html' || ext === 'htm') &&
    /<body>\s*<div>\s*<p>/i.test(raw) &&
    /<ruby>[^<]+<rt>/i.test(raw)
  )
    return rubyHtml(raw)
}
