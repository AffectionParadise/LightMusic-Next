import { parseLyric, type Furigana } from '../../core/lyrics'
import { stamp } from '../../core/neteaseLyrics'
import type { LyricsData } from './lyricFormats'

export function separateLanguages(a: string, b: string) {
  const script = (s: string) => {
    const han = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(s)
    const latin = /\p{Script=Latin}{2}/u.test(s)
    return han && !latin ? 1 : latin && !han ? 2 : 0
  }
  return script(a) * script(b) === 2
}

// A second square tag normally repeats the line. Only treat it as a word
// onset when another timestamp follows actual sung text.
export function normalizeClocks(raw: string) {
  return raw
    .replace(
      /\[(\d+):([0-5]\d):([0-5]\d)([.,]\d+)\]/g,
      (_, h, m, s, f) => '[' + (+h * 60 + +m) + ':' + s + f + ']'
    )
    .replace(/\[(\d+:\d+),(\d+)\]/g, '[$1.$2]')
    .replace(
      /^(\[\d+:\d+(?:\.\d+)?\])(\[\d+:\d+(?:\.\d+)?\][^\n]*[^\]\n]\[\d+:\d+(?:\.\d+)?\][^\n]*)$/gm,
      (_, start, rest: string) => start + rest.replace(/\[([\d:.]+)\]/g, '<$1>')
    )
}

function syllables(text: string, times: string, start: number) {
  const marks = [...times.matchAll(/<(\d+),(\d+)>/g)]
  let i = 0,
    out = '',
    previous = -1
  for (const [j, tag] of marks.entries()) {
    const pos = Number(tag[2]),
      at = Number(tag[1]),
      next = Number(marks[j + 1]?.[1])
    if (pos > text.length || pos < i || at < previous || !Number.isSafeInteger(at)) return text
    out += text.slice(i, pos)
    if (pos < text.length) out += '<' + (at - start) + ',' + (next > at ? next - at : 0) + '>'
    i = pos
    previous = at
  }
  return out + text.slice(i)
}

export function lrcTracks(raw: string): LyricsData {
  const rows = raw.split('\n')
  const owners = new Map<number, number>()
  const trans = new Map<number, string>(),
    roman = new Map<number, string>()
  const ruby = new Map<number, Furigana[]>()
  const key = (m: string, s: string) => Math.round((+m * 60 + Number(s.replace(':', '.'))) * 1000)
  const head = /^\[(\d+):(\d+(?:[.:]\d+)?)\](.*)$/
  for (const [i, row] of rows.entries()) {
    const match = row.match(head)
    if (!match || !match[3] || /^\[(?:tt|tr|fu|ro)(?::[^\]]*)?\]/i.test(match[3])) continue
    const t = key(match[1], match[2])
    const pair = match[3].split(/\s+\/\s+/)
    if (pair.length === 2 && separateLanguages(pair[0], pair[1])) {
      rows[i] = stamp(t) + pair[0]
      trans.set(t, pair[1])
    }
    const last = owners.get(t)
    if (last === i - 1 && !trans.has(t) && separateLanguages(rows[last], match[3])) {
      trans.set(t, match[3])
      rows[i] = ''
    } else owners.set(t, i)
  }
  for (const [i, row] of rows.entries()) {
    const m = row.match(/^\[(\d+):(\d+(?:[.:]\d+)?)\]\[(tt|tr|fu|ro)(?::([^\]]*))?\](.*)$/i)
    if (!m) continue
    const time = key(m[1], m[2]),
      index = owners.get(time)
    if (index === undefined) continue
    const body = m[5],
      type = m[3].toLowerCase()
    if (type === 'tt')
      rows[index] = stamp(time) + syllables(rows[index].replace(/^\[[^\]]+\]/, ''), body, time)
    if (type === 'tr' && (!trans.has(time) || /^zh/i.test(m[4]))) trans.set(time, body)
    if (type === 'fu' || type === 'ro') {
      const notes = Array.from(body.matchAll(/<([^<>]+?),(\d+),(\d+)>/g), (a) => ({
        reading: a[1],
        start: +a[2],
        end: +a[2] + +a[3]
      }))
      if (type === 'ro') roman.set(time, notes.length ? notes.map((x) => x.reading).join(' ') : body)
      else ruby.set(time, notes)
    }
    rows[i] = ''
  }
  const track = (values: Map<number, string>) => Array.from(values, ([t, v]) => stamp(t) + v).join('\n')
  const data: LyricsData = { lyric: rows.join('\n') }
  if (trans.size) data.translation = track(trans)
  if (roman.size) data.roman = track(roman)
  if (ruby.size) {
    const voices = parseLyric(data.lyric, data.translation, data.roman).filter((l) => !l.kind)
    for (const voice of voices) {
      const notes = ruby.get(Math.round(voice.time * 1000))
      if (notes)
        voice.furigana = notes.filter((note) => note.end <= voice.text.length && note.start < note.end)
    }
    data.voices = voices
  }
  return data
}

export function inlineRuby(data: LyricsData) {
  if (data.voices || !data.lyric.includes('{')) return
  const notation = /(\p{Script=Han}+)\{([\p{L}\p{M} '’-]+)\}/gu
  if (!notation.test(data.lyric)) return
  const voices = parseLyric(data.lyric, data.translation, data.roman).filter((l) => !l.kind)
  for (const v of voices) {
    let removed = 0
    v.text = v.text.replace(notation, (match, base: string, reading: string, pos: number) => {
      const start = pos - removed
      removed += match.length - base.length
      ;(v.furigana ??= []).push({ start, end: start + base.length, reading })
      return base
    })
    for (const word of v.words) word.text = word.text.replace(notation, '$1')
  }
  data.lyric = data.lyric.replace(notation, '$1')
  data.voices = voices
}
