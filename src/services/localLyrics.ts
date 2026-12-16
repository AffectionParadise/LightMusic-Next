import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { load } from 'cheerio'
import { netEaseLyric, stamp } from '../core/neteaseLyrics'
import {
  kugouLyrics,
  kuwoLyrics,
  miguLyrics,
  normalizeTimed,
  qqLyrics,
  qrcText,
  type LyricsData
} from './lyricFormats'

export const lyricExtensions = [
  'lml',
  'lrc',
  'ttml',
  'yrc',
  'qrc',
  'krc',
  'lrcx',
  'mrc',
  'lys',
  'elrc',
  'ksc',
  'trc',
  'srt',
  'vtt',
  'webvtt',
  'sbv',
  'smi',
  'sami',
  'ass',
  'ssa',
  'dfxp',
  'xml',
  'json',
  'txt'
]
const limit = 4000000

function decode(b: Buffer) {
  if (b[0] === 255 && b[1] === 254) return new TextDecoder('utf-16le').decode(b)
  if (b[0] === 254 && b[1] === 255) return new TextDecoder('utf-16be').decode(b)
  try {
    return new TextDecoder('utf8', { fatal: true }).decode(b)
  } catch {
    return new TextDecoder('gb18030').decode(b)
  }
}

function ms(raw?: string) {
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

type Cue = { start: number; end: number; text: string; translation?: string; roman?: string }
function cues(rows: Cue[]): LyricsData {
  const lyric: string[] = [],
    translation: string[] = [],
    roman: string[] = []
  for (const { start, end, text, translation: sub, roman: pron } of rows) {
    if (!Number.isSafeInteger(start) || !text.trim()) continue
    lyric.push(stamp(start) + text)
    if (Number.isSafeInteger(end) && end > start) lyric.push(stamp(end))
    if (sub) translation.push(stamp(start) + sub)
    if (pron) roman.push(stamp(start) + pron)
  }
  if (!lyric.length) throw Error('No timed lyrics')
  return {
    lyric: lyric.join('\n'),
    translation: translation.join('\n') || undefined,
    roman: roman.join('\n') || undefined
  }
}

function enhanced(text: string, start: number, end: number) {
  const tags = [...text.matchAll(/<((?:\d+:){1,2}\d+(?:\.\d+)?)>/g)]
  if (!tags.length) return text
  const result = [text.slice(0, tags[0].index)]
  for (const [i, tag] of tags.entries()) {
    const word = text.slice(tag.index + tag[0].length, tags[i + 1]?.index)
    const at = ms(tag[1]),
      until = tags[i + 1] ? ms(tags[i + 1][1]) : end
    if (word) result.push('<' + (at - start) + ',' + (until > at ? until - at : 0) + '>' + word)
  }
  return result.join('')
}

function subtitle(raw: string, ass: boolean) {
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
          .replace(/<\/?[a-z][^>]*>/gi, '')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
      )
      rows.push({ start, end, text: enhanced(main, start, end), translation: rest.join(' ') })
    }
  }
  return cues(rows)
}

// TTML presents absolute clock times in most music files. Keep the whitespace
// between syllables, excluding annotations from the sung line.
function ttml(raw: string) {
  const $ = load(raw, { xml: true }),
    rows: Cue[] = []
  const extra = new Map<string, string[]>()
  $('*[for]').each((_, el) => {
    const key = $(el).attr('for')!
    const pair = extra.get(key) || []
    pair[$(el).parents().is('transliterations,transliteration,romanizations') ? 1 : 0] = $(el).text().trim()
    extra.set(key, pair)
  })
  $('body p, body tt\\:p, tt\\:body tt\\:p').each((_, el) => {
    const p = $(el),
      pair = extra.get(p.attr('itunes:key') || p.attr('xml:id') || '') || []
    let translation = pair[0],
      roman = pair[1]
    p.find('*').each((_, child) => {
      const node = $(child),
        role = node.attr('ttm:role') || node.attr('role') || ''
      if (/translat/i.test(role)) {
        translation = node.text().trim()
        node.remove()
      } else if (/roman|translit/i.test(role)) {
        roman = node.text().trim()
        node.remove()
      } else if (child.name === 'br') node.replaceWith(' ')
    })
    const spans = p
      .find('[begin]')
      .filter((_, item) => !$(item).find('[begin]').length)
      .toArray()
    const start = ms(p.attr('begin') || $(spans[0]).attr('begin'))
    let end = ms(p.attr('end'))
    if (!Number.isFinite(end)) end = start + ms(p.attr('dur'))
    if (!Number.isFinite(end)) end = ms($(spans.at(-1)).attr('end'))
    spans.forEach((item, i) => {
      const word = $(item),
        at = ms(word.attr('begin'))
      let until = ms(word.attr('end'))
      if (!Number.isFinite(until)) until = at + ms(word.attr('dur'))
      if (!Number.isFinite(until)) until = spans[i + 1] ? ms($(spans[i + 1]).attr('begin')) : end
      if (Number.isFinite(at))
        word.text('<' + (at - start) + ',' + (until > at ? until - at : 0) + '>' + word.text())
    })
    rows.push({ start, end, text: p.text().replace(/\s+/g, ' ').trim(), translation, roman })
  })
  return cues(rows)
}

function lrc(raw: string) {
  if (!/<\d+:\d+/.test(raw)) return raw
  const rows = raw.split('\n'),
    times = rows.map((row) => ms(row.match(/^\[([\d:.]+)\]/)?.[1]))
  return rows
    .map((row, i) => (Number.isFinite(times[i]) ? enhanced(row, times[i], times[i + 1]) : row))
    .join('\n')
}

// KSC is a list of karaoke.add(a,b,text,durations) statements. Parse only
// the quoted data fields, never execute any code from a lyric file.
function karaoke(raw: string) {
  const rows: Cue[] = []
  for (const line of raw.split('\n')) {
    const match = line.match(
      /karaoke\.add\s*\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*,\s*['"](.*?)['"]\s*,\s*['"]([\d,\s]*)['"]/i
    )
    if (!match) continue
    const [, from, to, original, times] = match
    const parts = Array.from(original.matchAll(/\[([^\]]+)\]|(.)/gu), (m) => m[1] || m[2])
    const durations = times
      .split(',')
      .filter((x) => x.trim())
      .map(Number)
    let at = 0
    const text =
      parts.length !== durations.length
        ? parts.join('')
        : parts
            .map((word, i) => {
              const marker = '<' + at + ',' + durations[i] + '>'
              at += durations[i]
              return marker + word
            })
            .join('')
    rows.push({ start: ms(from), end: ms(to), text })
  }
  return cues(rows)
}

function sami(raw: string) {
  const rows: Cue[] = []
  for (const section of raw.split(/<sync\b/i).slice(1)) {
    const start = Number(section.match(/^[^>]*?\bstart\s*=\s*["']?(\d+)/i)?.[1])
    if (!Number.isFinite(start)) continue
    if (rows.length) rows[rows.length - 1].end = start
    const [text, translation] = load(section.slice(section.indexOf('>') + 1))('p')
      .toArray()
      .map((node) => load(node).text().trim())
    if (text) rows.push({ start, end: NaN, text, translation })
  }
  return cues(rows)
}

function jsonLyrics(raw: string): LyricsData {
  const data = JSON.parse(raw)
  const get = (...keys: string[]) => {
    for (const key of keys) {
      const value = data?.[key]?.lyric ?? data?.[key]
      if (typeof value === 'string' && value.trim()) return value
    }
  }
  const main = get('yrc', 'klyric', 'lxlyric', 'lyric', 'lrc')
  if (!main) throw Error('Invalid lyrics')
  return {
    lyric: lrc(netEaseLyric(main)),
    translation: get('ytlrc', 'tlyric', 'tlyricContent', 'translation'),
    roman: get('yromalrc', 'romalrc', 'rlyric', 'roman')
  }
}

export async function decodeLyrics(buf: Buffer, ext: string): Promise<LyricsData> {
  if (!buf.length || buf.length > limit) throw Error('Invalid lyric size')
  if (buf.toString('ascii', 0, 4) === 'krc1') return kugouLyrics(buf.toString('base64'))
  if (buf.toString('ascii', 0, 10).toLowerCase() === 'tp=content') return kuwoLyrics(buf)
  const raw = decode(buf).replace(/\r\n?/g, '\n').trim()
  if (!raw || raw.includes('\0')) throw Error('Invalid text')
  switch (ext.toLowerCase().replace(/^\./, '')) {
    case 'ksc':
      return karaoke(raw)
    case 'trc':
      return {
        lyric: raw
          .split('\n')
          .map((line) => {
            let offset = 0
            return line.replace(/<(\d{1,8})>/g, (_, value) => {
              const mark = '<' + offset + ',' + value + '>'
              offset += Number(value)
              return mark
            })
          })
          .join('\n')
      }
    case 'smi':
    case 'sami':
      return sami(raw)
    case 'sbv':
      return subtitle(raw.replace(/^([\d:.]+),([\d:.]+)$/gm, '$1 --> $2'), false)
    case 'webvtt':
    case 'srt':
    case 'vtt':
      return subtitle(raw, false)
    case 'ssa':
    case 'ass':
      return subtitle(raw, true)
    case 'json':
      return jsonLyrics(raw)
    case 'yrc':
      return { lyric: netEaseLyric(raw) }
    case 'krc':
      return kugouLyrics(Buffer.from(raw).toString('base64'))
    case 'mrc':
      return { lyric: miguLyrics(raw) }
    case 'lys': {
      const rows: Cue[] = []
      for (const line of raw.split('\n')) {
        const parts = [...line.matchAll(/([^()]*)\((\d+),(\d+)\)/g)]
        if (!parts.length) continue
        const start = Number(parts[0][2]),
          last = parts.at(-1)!
        rows.push({
          start,
          end: Number(last[2]) + Number(last[3]),
          text: parts
            .map((p) => '<' + (Number(p[2]) - start) + ',' + p[3] + '>' + p[1].replace(/^\[\d+\]/, ''))
            .join('')
        })
      }
      return cues(rows)
    }
    case 'qrc':
    case 'xml':
    case 'dfxp':
    case 'ttml': {
      if (/<(?:tt:)?tt[\s>]/i.test(raw)) return ttml(raw)
      if (/LyricContent\s*=/.test(raw)) {
        const content = load(raw, { xml: true })('[LyricContent]').first().attr('LyricContent')
        if (content) return { lyric: normalizeTimed(content, true) }
      }
      if (/<content>/i.test(raw)) return qqLyrics(raw)
      if (/^[0-9a-f]+$/i.test(raw)) return { lyric: await qrcText(raw) }
      if (raw.startsWith('[')) return { lyric: normalizeTimed(raw, true) }
      throw Error('Unsupported lyrics')
    }
    default:
      return { lyric: lrc(raw) }
  }
}

export async function readLyrics(file: string) {
  const info = await stat(file)
  if (!info.isFile() || info.size > limit) throw Error('Invalid lyrics file')
  const data = await decodeLyrics(await readFile(file), extname(file))
  if (!data.lyric.trim()) throw Error('Empty lyrics')
  return data
}

export async function sidecar(path: string) {
  const stem = path.slice(0, path.length - extname(path).length)
  async function first(suffixes: string[]) {
    for (const suffix of suffixes) {
      try {
        return await readLyrics(stem + '.' + suffix)
      } catch {
        continue
      }
    }
  }
  const data = await first(lyricExtensions)
  if (!data) return
  const [trans, roman] = await Promise.all([
    data.translation ? undefined : first(['trans.lrc', 'translation.lrc', 't.lrc']),
    data.roman ? undefined : first(['roma.lrc', 'roman.lrc', 'romaji.lrc'])
  ])
  return {
    lyric: data.lyric,
    translation: data.translation || trans?.lyric,
    roman: data.roman || roman?.lyric
  }
}
