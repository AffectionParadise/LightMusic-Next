import type { Cue } from './structuredLyrics'
import type { LyricsData } from './lyricFormats'
import { stamp } from '../../core/neteaseLyrics'
import { separateLanguages } from './lrcAttachments'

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
    roman: string[] = []
  for (const { start, end, text, translation: sub, roman: pron } of rows) {
    if (!text.trim()) continue
    const tag = Number.isSafeInteger(start) && start >= 0 ? stamp(start) : ''
    lyric.push(tag + (tag ? text : text.replace(/<-?\d+,-?\d+>/g, '')))
    if (tag && Number.isSafeInteger(end) && end > start) lyric.push(stamp(end))
    translation.push(sub ? tag + sub : '')
    roman.push(pron ? tag + pron : '')
  }
  if (!lyric.length) throw Error('No lyrics')
  return {
    lyric: lyric.join('\n'),
    translation: translation.some(Boolean) ? translation.join('\n') : undefined,
    roman: roman.some(Boolean) ? roman.join('\n') : undefined
  }
}

// 允许发布纯文本，禁止将来源数值默认值误当作零时间戳。
export function published(rows: Cue[]): LyricsData {
  if (rows.some((row) => Number.isSafeInteger(row.start))) return cues(rows)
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
      const [main = '', ...rest] = lines.slice(i + 1).map((s) =>
        s
          .replace(/<ruby>([^<]+)<rt>([^<]+)<\/rt><\/ruby>/gi, '$1{$2}')
          .replace(/<\/?[a-z][^>]*>/gi, '')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
      )
      const translation = rest.length && separateLanguages(main, rest[0]) ? rest.join(' ') : undefined
      const line = translation
        ? main
        : [main, ...rest].join(' ').replace(/(\p{Script=Han}) +(?=\p{Script=Han})/gu, '$1')
      rows.push({ start, end, text: enhanced(line, start, end), translation })
    }
  }
  return cues(rows)
}
