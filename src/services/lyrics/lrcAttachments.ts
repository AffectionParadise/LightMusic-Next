import { lyricOffsetSeconds, parseLyric, type Furigana } from '../../core/lyrics'
import { normalizeLyricTags } from '../../core/lyricText'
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

// 第二个方括号标签通常表示重复行，仅当真实唱词后另有时间戳才视为词起点。
export function normalizeClocks(raw: string) {
  return normalizeLyricTags(raw)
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

// 同刻三行只有在书写系统分别对应原文、拉丁读音和汉字译文时才自动拆分。
// 两种语言混写、三声部合唱或多于三行时不根据排列顺序猜测。
export function parallelVerse(values: string[]) {
  if (values.length !== 3) return
  const result = { main: '', sub: '', roman: '' }
  for (const value of values) {
    const text = value.replace(/<-?\d+,-?\d+>|<[\d:.]+>/g, '')
    const native = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text)
    const chinese = /\p{Script=Han}/u.test(text)
    const latin = /\p{Script=Latin}/u.test(text)
    if (native && !latin) result.main = value
    else if (chinese && !latin) result.sub = value
    else if (latin && !native && !chinese) result.roman = value
  }
  if (result.main && result.sub && result.roman) return result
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
    if (i + 2 < rows.length && i > (owners.get(t) ?? -2) + 1 && !trans.has(t)) {
      const group = rows.slice(i, i + 4).map(s => s.match(head))
      const same = (m: RegExpMatchArray | null) => m && key(m[1], m[2]) === t && !m[3].startsWith('[')
      if (same(group[1]) && same(group[2]) && !same(group[3])) {
        const triple = parallelVerse(group.slice(0, 3).map(m => m![3]))
        if (triple) {
          rows[i] = stamp(t) + triple.main
          rows[i + 1] = rows[i + 2] = ''
          owners.set(t, i)
          trans.set(t, triple.sub)
          roman.set(t, triple.roman)
          continue
        }
      }
    }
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
    const offset = lyricOffsetSeconds(data.lyric)
    for (const voice of voices) {
      const notes = ruby.get(Math.round((voice.time + offset) * 1000))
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
