import type { Cue } from './structuredLyrics'
import type { LyricsData } from './lyricFormats'
import { stamp } from '../../core/neteaseLyrics'
import { kanaLanguage, romanLanguage } from './vocalTrack'
import { parallelVerse, separateLanguages } from './lrcAttachments'

export function ms(raw?: string) {
  if (!raw) return NaN
  const unit = raw.match(/^(\d+(?:\.\d+)?)(ms|s|m|h)$/)
  if (unit) return Math.round(Number(unit[1]) * { ms: 1, s: 1000, m: 60000, h: 3600000 }[unit[2]]!)
  if (!/^(?:\d+:){0,2}\d+(?:[.,]\d+)?$/.test(raw)) return NaN
  return Math.round(
    raw
      .replace(',', '.')
      .split(':')
      .reduce((t, x) => 60 * t + Number(x), 0) * 1000
  )
}

export function cues(rows: Cue[]): LyricsData {
  const lyric: string[] = [],
    translation: string[] = [],
    roman: string[] = [],
    kana: string[] = []
  for (const { start, end, text, translation: sub, roman: pron, kana: reading } of rows) {
    if (!text.trim()) continue
    const tag = Number.isSafeInteger(start) && start >= 0 ? stamp(start) : ''
    lyric.push(tag + (tag ? text : text.replace(/<-?\d+,-?\d+>/g, '')))
    if (tag && Number.isSafeInteger(end) && end > start) lyric.push(stamp(end))
    translation.push(sub ? tag + sub : '')
    roman.push(pron ? tag + pron : '')
    kana.push(reading ? tag + reading : '')
  }
  if (!lyric.length) throw Error('No lyrics')
  return {
    lyric: lyric.join('\n'),
    translation: translation.some(Boolean) ? translation.join('\n') : undefined,
    roman: roman.some(Boolean) ? roman.join('\n') : undefined,
    ...(kana.some(Boolean) && { kana: kana.join('\n') })
  }
}

// 允许发布纯文本，禁止将来源数值默认值误当作零时间戳。
export function published(rows: Cue[]): LyricsData {
  if (rows.some(row => Number.isSafeInteger(row.start) || row.translation || row.roman || row.kana)) return cues(rows)
  return { lyric: rows.map((row) => row.text).join('\n') }
}

export function enhanced(text: string, start: number, end: number) {
  const tags = [...text.matchAll(/<((?:\d+:){1,2}\d+(?:\.\d+)?)>/g)]
  if (!tags.length) return text
  if (!Number.isFinite(start)) return text.replace(/<((?:\d+:){1,2}\d+(?:\.\d+)?)>/g, '')
  const result = [text.slice(0, tags[0].index)]
  for (const [i, tag] of tags.entries()) {
    const word = text.slice(tag.index + tag[0].length, tags[i + 1]?.index)
    const at = ms(tag[1]),
      until = tags[i + 1] ? ms(tags[i + 1][1]) : end
    if (word) result.push('<' + (at - start) + ',' + (until > at ? until - at : 0) + '>' + word)
  }
  return result.join('')
}

// WebVTT 的一个 ruby 可以包含多对底文和 rt，最后一个 rt 还允许省略结束标签。
// 仅把整行语言说明用于分轨。句内短暂切换语言和普通换行仍是原句的一部分。
function cueText(input: string) {
  const lang = input.trim().match(/^<lang(?:\.[^\s>]+)?\s+([a-z0-9-]+)>(.*?)<\/lang>$/i)?.[1] || ''
  const text = input
    .replace(/<ruby(?:\.[^>]*)?>(.*?)<\/ruby>/gi, (_, body: string) =>
      body.replace(/<rp>.*?<\/rp>/gi, '')
        .replace(/<rt(?:\.[^>]*)?>([^<>]*)(?:<\/rt>|$)/gi, '{$1}'))
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
  return { text, lang: lang.toLowerCase() }
}

function cueRows(rows: string[], start: number, end: number): Cue {
  const [first, ...rest] = rows.map(cueText)
  const trio = !first?.lang && rest.every(row => !row.lang)
    ? parallelVerse([first?.text ?? '', ...rest.map(row => row.text)]) : undefined
  if (trio) return { start, end, text: enhanced(trio.main, start, end),
    translation: enhanced(trio.sub, start, end), roman: enhanced(trio.roman, start, end) }
  const main = [first?.text || '']
  const sub: string[] = [], roman: string[] = [], kana: string[] = []
  for (const { text, lang } of rest) {
    if (lang && lang !== first?.lang && kanaLanguage(lang)) kana.push(text)
    else if (lang && lang !== first?.lang && romanLanguage(lang)) roman.push(text)
    else if (lang && first?.lang) (lang === first.lang ? main : sub).push(text)
    else if (sub.length || separateLanguages(main[0], text)) sub.push(text)
    else main.push(text)
  }
  const secondary = (parts: string[]) => parts.length ? enhanced(parts.join(' '), start, end) : undefined
  return {
    start, end,
    text: enhanced(main.join(' ').replace(/(\p{Script=Han}) +(?=\p{Script=Han})/gu, '$1'), start, end),
    translation: secondary(sub), roman: secondary(roman), kana: secondary(kana)
  }
}

export function subtitle(raw: string, ass: boolean) {
  const rows: Cue[] = []
  if (ass) {
    for (const line of raw.split('\n')) {
      if (!/^Dialogue:/i.test(line)) continue
      const fields = line.split(','),
        start = ms(fields[1]?.trim()),
        end = ms(fields[2]?.trim())
      let offset = 0
      const text = fields
        .slice(9)
        .join(',')
        .replace(/\{([^}]*)\}/g, (_, tags: string) => {
          const absolute = tags.match(/\\kt(\d+)/i)
          if (absolute) offset = Number(absolute[1]) * 10
          const k = tags.match(/\\k[fo]?(\d+)/i)
          if (!k) return ''
          const length = Number(k[1]) * 10,
            at = offset
          offset += length
          return '<' + at + ',' + length + '>'
        })
        .replace(/\\[nNh]/g, ' ')
      rows.push({ start, end, text })
    }
  } else {
    for (const block of raw.split(/\n[ \t]*\n+/)) {
      const lines = block.split('\n'),
        i = lines.findIndex((l) => l.includes('-->'))
      if (i < 0) continue
      const times = lines[i].trim().split(/\s*-->\s*/)
      const start = ms(times[0]),
        end = ms(times[1]?.split(/\s/)[0])
      rows.push(cueRows(lines.slice(i + 1), start, end))
    }
  }
  return cues(rows)
}
