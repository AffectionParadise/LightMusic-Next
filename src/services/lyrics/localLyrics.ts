import { readFile, readdir, stat } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { load } from 'cheerio'
import { timedPart, type Line } from '../../core/lyrics'
import { netEaseLyric, stamp } from '../../core/neteaseLyrics'
import {
  kugouLyrics,
  kuwoLyrics,
  kuwoText,
  lizhiLyrics,
  miguDocument,
  normalizeTimed,
  qqLyrics,
  qrcText,
  type LyricsData
} from './lyricFormats'

import { musicXml, packedSong, scoreText, singingGame } from './scoreLyrics'
import { convert,encodedCaptions } from './captionEngine'
import { asLyrics, extraText, midiLyrics } from './extraText'
import { legacyLyric, lyricExtensions, interchange, sidecarExtensions } from '../../shared/lyricFiles'
export { lyricExtensions }
// Import-only extensions never enter the download suffix allowlist.
export const songFileExtensions = [
  ...sidecarExtensions,
  'mid',
  'midi',
  'kar',
  'abc',
  'ly',
  'mxl',
  'cdg',
  'zip'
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
  const root = $.root().children().first()
  const parameter = (key: string) => root.attr('ttp:' + key) || root.attr(key)
  const number = (key: string, fallback: number) => {
    const v = Number(parameter(key))
    return v > 0 && Number.isFinite(v) ? v : fallback
  }
  const [num, den] = (parameter('frameRateMultiplier') || '1 1').trim().split(/\s+/).map(Number)
  const fps = number('frameRate',30) * (num>0 && den>0 ? num/den : 1)
  const parts = number('subFrameRate',1)
  const ticks = number('tickRate',parameter('frameRate') ? fps*parts : 1)
  function clock(value?: string) {
    const f = value?.match(/^(\d+):(\d{2}):(\d{2}):(\d+)(?:\.(\d+))?$/)
    if(f) return Math.round((+f[1]*3600 + +f[2]*60 + +f[3] + (+f[4]+Number(f[5]||0)/parts)/fps)*1000)
    const u = value?.match(/^(\d+(?:\.\d+)?)([ft])$/)
    return u ? Math.round(+u[1]*1000/(u[2]==='f'?fps:ticks)) : ms(value)
  }
  const paragraphs = $('body p, body tt\\:p, tt\\:body tt\\:p')
  const extra = new Map<string, Partial<Record<'sub' | 'roman', typeof paragraphs>>>()
  $('[for]').each((_, el) => {
    const key = $(el).attr('for')!
    const pair = extra.get(key) ?? {}
    const type = $(el).parents().is('transliterations,transliteration,romanizations') ? 'roman' : 'sub'
    pair[type] = $(el)
    extra.set(key, pair)
  })
  // Read an independent main, backing, translation or pronunciation clock.
  function timedText(node: typeof paragraphs, from: number, until: number, separate: boolean) {
    node.find('br,tt\\:br').replaceWith(' ')
    const spans = node
      .find('[begin]')
      .toArray()
      .flatMap((item) => {
        const word = $(item)
        const begin = clock(word.attr('begin'))
        if (word.find('[begin]').length || !Number.isSafeInteger(begin)) return []
        const end = clock(word.attr('end'))
        return [{ word, begin, end: Number.isFinite(end) ? end : begin + clock(word.attr('dur')) }]
      })
    const own = clock(node.attr('begin'))
    const start =
      separate && spans.length
        ? spans[0].begin
        : Number.isSafeInteger(own)
          ? own
          : (spans[0]?.begin ?? from)
    if (!Number.isSafeInteger(start)) return
    let end = clock(node.attr('end'))
    if (!Number.isFinite(end)) end = start + clock(node.attr('dur'))
    const tail = spans.at(-1)?.end
    if ((separate || !Number.isFinite(end)) && tail != null && Number.isFinite(tail)) end = tail
    if (!Number.isFinite(end)) end = until
    spans.forEach(({ word, begin, end: stop }, j) => {
      const finish = Number.isFinite(stop) ? stop : (spans[j + 1]?.begin ?? end)
      word.text('<' + (begin - start) + ',' + (finish > begin ? finish - begin : 0) + '>' + word.text())
    })
    const text = node.text().replace(/\s+/g, ' ').trim()
    const voice = timedPart(start, end, text)
    if (!voice.text.trim()) return
    return { voice, start, end, text }
  }
  const voices: Line[] = []
  const pending: Line[] = []
  const agents = new Map<string, 'start' | 'end'>()
  paragraphs.each((i, el) => {
    const p = $(el)
    const agentOf = (node: typeof p) => node.attr('ttm:agent') || node.attr('agent')
    const roleOf = (node: typeof p) => node.attr('ttm:role') || node.attr('role') || ''
    const bg = (node: typeof p) => /(?:^|\s)x-bg(?:$|\s)/i.test(roleOf(node))
    const owner = agentOf(p) || agentOf(p.parents('[ttm\\:agent],[agent]').first())
    const keyOf = (node: typeof p) => node.attr('itunes:key') || node.attr('xml:id')
    const id = keyOf(p) || 'p' + i
    const from = clock(p.attr('begin')),
      to = clock(p.attr('end'))
    const until = Number.isFinite(to) ? to : from + clock(p.attr('dur'))
    // Extract each vocal subtree before taking the parent's text. The p
    // clock may cover both singers, including a backing pickup or a tail.
    function part(node: typeof p, key: string, separate: boolean) {
      const pair = { ...extra.get(key) }
      const ruby: { base: string; reading: string }[] = []
      node.find('ruby,[tts\\:ruby="container"],[ruby="container"]').each((_, el) => {
        const element = $(el)
        const reading = element.find('rt,[tts\\:ruby="text"],[ruby="text"]').remove().text().trim()
        element.find('rp,[tts\\:ruby="delimiter"]').remove()
        const base = element.text().trim()
        if (base && /^[ぁ-ゖァ-ヺー]+$/u.test(reading)) ruby.push({ base, reading })
      })
      let kana: string | undefined
      node.find('*').each((_, child) => {
        const annotation = $(child)
        const role = roleOf(annotation)
        if (/kana|furigana/i.test(role)) kana = annotation.remove().text().trim()
        else if (/roman|translit/i.test(role)) pair.roman = annotation.remove()
        else if (/translat/i.test(role)) pair.sub = annotation.remove()
      })
      const parsed = timedText(node, from, until, separate)
      if (!parsed) return
      const { voice, start, end, text } = parsed
      if (kana) voice.kana = kana
      let cursor = 0
      for (const { base, reading } of ruby) {
        const start = voice.text.indexOf(base, cursor)
        if (start < 0) continue
        cursor = start + base.length
        const spans = (voice.furigana ??= [])
        spans.push({ start, end: cursor, reading })
      }
      voice.id = key
      voice.agent = agentOf(node) ?? owner
      for (const type of ['sub', 'roman'] as const) {
        const annotation = pair[type]
        if (!annotation) continue
        const track = timedText(annotation.clone(), start, end, true)?.voice
        if (!track) continue
        voice[type] = track.text
        if (track.words.length) voice[type === 'sub' ? 'subWords' : 'romanWords'] = track.words
      }
      return { voice, cue: { start, end, text, translation: voice.sub, roman: voice.roman } }
    }
    const backing: Line[] = []
    const layers = p
      .find('*')
      .filter((_, child) => bg($(child)))
      .toArray()
    for (const [j, child] of layers.entries()) {
      const layer = $(child)
      const item = part(layer, keyOf(layer) ?? id + '-bg' + j, true)
      if (item) backing.push(item.voice)
      layer.remove()
    }
    const main = part(p, id, backing.length > 0)
    if (!main || bg(p)) {
      // A separate x-bg paragraph can precede the first lead, or be a
      // wrapper with no lead text of its own.
      const prev = voices.at(-1)
      const target = prev ? (prev.backing ??= []) : pending
      if (main) target.push(main.voice)
      target.push(...backing)
      return
    }
    const line = main.voice
    if (pending.length || backing.length) line.backing = [...pending.splice(0), ...backing]
    voices.push(line)
    rows.push(main.cue)
  })
  // A backing-only file still has readable timed text.
  for (const voice of pending) {
    voices.push(voice)
    rows.push({
      start: Math.round(voice.time * 1000),
      end: Math.round((voice.endTime ?? NaN) * 1000),
      text: voice.text,
      translation: voice.sub,
      roman: voice.roman
    })
  }
  for (const lead of voices)
    for (const part of [lead, ...(lead.backing ?? [])]) {
      if (part.agent && !agents.has(part.agent)) agents.set(part.agent, agents.size % 2 ? 'end' : 'start')
    }
  if (agents.size > 1)
    for (const lead of voices) {
      lead.side = lead.agent ? agents.get(lead.agent) : undefined
      for (const part of lead.backing ?? []) part.side = (part.agent && agents.get(part.agent)) || lead.side
    }
  return { ...cues(rows), rawTtml: raw, voices: voices.sort((a, b) => a.time - b.time) }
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

function lyricTextTrack(raw: string) {
  if (/^\[\d+,\d+\].*<\d+,-?\d+,\d+>/m.test(raw)) return normalizeTimed(raw)
  if (/^\[\d+,\d+\].*\(\d+,\d+\)/m.test(raw)) return normalizeTimed(raw, true)
  return lrc(netEaseLyric(raw))
}
function jsonLyrics(raw: string): LyricsData {
  const data = JSON.parse(raw)
  if (Array.isArray(data?.lines) || Array.isArray(data?.data?.lines)) return { lyric: lizhiLyrics(data) }
  const list = data?.lrclist ?? data?.data?.lrclist
  if (Array.isArray(list))
    return { lyric: lizhiLyrics({ lines: list.map((l) => ({ time: l?.time, text: l?.lineLyric })) }) }
  const get = (...keys: string[]) => {
    for (const key of keys) {
      const value = data?.[key]?.lyric ?? data?.[key]
      if (typeof value === 'string' && value.trim()) return value
    }
  }
  const main = get('yrc', 'klyric', 'lxlyric', 'lyric', 'lrc', 'lyrics', 'plain')
  if (!main) throw Error('Invalid lyrics')
  const normalize = (value?: string) => (value ? lyricTextTrack(value) : undefined)
  return {
    lyric: lyricTextTrack(main),
    translation: normalize(get('ytlrc', 'tlyric', 'tlyricContent', 'translation')),
    kana: normalize(get('kana', 'furigana')),
    roman: normalize(get('roma', 'yromalrc', 'romalrc', 'rlyric', 'roman'))
  }
}

export async function decodeLyrics(buf: Buffer, ext: string): Promise<LyricsData> {
  const format = ext.toLowerCase().replace(/^\./, '')
  const result = await decodeDocument(buf, format)
  if (result.graphic) return result
  if (!result.lyric.trim()) throw Error('Empty lyrics')
  // A broken karaoke file must not shadow a working line-timed fallback.
  if (['yrc', 'qrc', 'krc', 'mrc', 'lrcx'].includes(format)) {
    const text = result.lyric.replace(/<-?\d+,-?\d+>/g, '')
    if (!/^\s*\[\d+:\d+(?:[.:]\d+)?\][^\S\r\n]*\S/m.test(text)) throw Error('Missing lyric timing')
  }
  return result
}

async function decodeDocument(buf: Buffer, ext: string): Promise<LyricsData> {
  if (ext === 'cdg' || ext === 'zip') {
    if (buf.length > 32000000) throw Error('Invalid song archive')
    const graphic = ext === 'cdg' ? buf : packedSong(buf, true)
    if (
      graphic.length > 12000000 ||
      graphic.length % 24 ||
      !graphic.some(
        (b, i) => i % 24 === 0 && (b & 63) === 9 && [1, 6, 30, 31, 38].includes(graphic[i + 1] & 63)
      )
    )
      throw Error('Invalid CD+G')
    return { lyric: '', graphic }
  }
  if (!buf.length || buf.length > limit) throw Error('Invalid lyric size')
  if (buf.toString('ascii', 0, 4) === 'krc1') return kugouLyrics(buf.toString('base64'))
  if (buf.toString('ascii', 0, 10).toLowerCase() === 'tp=content') return kuwoLyrics(buf)
  if (ext === 'mxl') return musicXml(decode(packedSong(buf, false)))
  if (['mid', 'midi', 'kar'].includes(ext)) return midiLyrics(buf)
  const raw = decode(buf).replace(/\r\n?/g, '\n').trim()
  if (!raw || raw.includes('\0')) throw Error('Invalid text')
  if (['itt', 'tt', 'ismt'].includes(ext) && /<(?:tt:)?tt[\s>]/i.test(raw)) return ttml(raw)
  if (ext === 'musicxml' || (ext === 'xml' && /<score-partwise\b/i.test(raw))) return musicXml(raw)
  if (['cho', 'chopro', 'chordpro', 'abc', 'ly', 'mei'].includes(ext)) return scoreText(raw, ext)
  if (ext === 'txt' && /^#BPM:/im.test(raw) && /^[:*RF]\s+-?\d+/m.test(raw)) return singingGame(raw)
  if (ext === 'wsrt') return subtitle(raw, false)
  if (interchange.includes(ext) || ['json', 'xml', 'txt'].includes(ext)) {
    const rows = extraText(raw, ext)
    if (rows.length) return asLyrics(rows)
    if (interchange.includes(ext)) throw Error('Requires extension reader')
  }
  switch (ext) {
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
    case 'lrcx': {
      const parsed = /\[kuwo:|<\d+,-\d+>/.test(raw) ? kuwoText(raw) : { lyric: lrc(raw) }
      return { ...parsed, sourceText: raw }
    }
    case 'lrc':
    case 'yrc':
      return { lyric: lyricTextTrack(raw) }
    case 'krc':
      return kugouLyrics(Buffer.from(raw).toString('base64'))
    case 'mrc': {
      const sourceText = miguDocument(raw)
      return { lyric: normalizeTimed(sourceText, true), sourceText }
    }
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

export async function readLyrics(file: string, signal?: AbortSignal) {
  const info = await stat(file)
  const format = extname(file).slice(1).toLowerCase()
  const maxBytes = format === 'zip' ? 32000000 : format === 'cdg' ? 12000000 : limit
  if (!info.isFile() || info.size > maxBytes) throw Error('Invalid lyrics file')
  const buffer = await readFile(file, { signal })
  if(encodedCaptions(format,buffer)){
    const [track]=await convert(file,['mcc','scc'].includes(format)?30000/1001:25,signal)
    if(!track)throw Error('No captions')
    const data=asLyrics(track.cues)
    return {...data,format,sourceText:data.lyric}
  }
  const data = await decodeLyrics(buffer, format).catch(async (error) => {
    if (
      !interchange.includes(format) &&
      !['xml', 'json', 'srt', 'vtt', 'ssa', 'ass', 'ttml', 'dfxp'].includes(format)
    )
      throw error
    const [converted] = await convert(file, 25, signal)
    if (!converted) throw error
    return asLyrics(converted.cues)
  })
  if (data.graphic) return { ...data, format: 'cdg' }
  data.format = format === legacyLyric ? undefined : format
  data.sourceText ??= interchange.includes(format) || format === 'mxl' ? data.lyric : decode(buffer)
  return data
}

export function lyricQuality(data: LyricsData) {
  if (data.graphic) return 2
  const text = data.lyric
  if (/^\s*<(?:!doctype|html|body|script|head|error)\b/i.test(text) || text.includes('\0')) return 0
  const visible = text
    .replace(/<[-\d]+,[-\d]+>/g, '')
    .replace(/\[[^\]\n]*\]/g, '')
    .trim()
  if (!visible || /^(?:暂无歌词|暂无歌词信息|歌词加载失败|no lyrics(?: available)?)[。.!]?$/i.test(visible))
    return 0
  if (/^\s*\[\d+:\d+(?:[.:]\d+)?\].*<[-\d]+,[-\d]+>\S/m.test(text)) return 3
  if (/^\s*\[\d+:\d+(?:[.:]\d+)?\]\s*\S/m.test(text)) return 2
  return 1
}

export async function sidecar(
  path: string,
  signal?: AbortSignal,
  embedded?: () => Promise<LyricsData | undefined>
) {
  const stem = path.slice(0, path.length - extname(path).length)
  // Enumerate once. A directory can contain multiple encodings of the same lyrics.
  const dir = dirname(path),
    prefix = basename(stem) + '.'
  const names = new Map<string, string>()
  const files = await readdir(dir).catch(() => undefined)
  for (const file of files || []) {
    if (file.slice(0, prefix.length).toLowerCase() === prefix.toLowerCase())
      names.set(file.slice(prefix.length).toLowerCase(), file)
  }
  async function first(suffixes: string[]) {
    let best: Awaited<ReturnType<typeof readLyrics>> | undefined
    let quality = 0
    for (const suffix of suffixes) {
      signal?.throwIfAborted()
      const filename = names.get(suffix)
      if (files && !filename) continue
      try {
        const candidate = await readLyrics(filename ? join(dir, filename) : stem + '.' + suffix, signal)
        const score = lyricQuality(candidate)
        if (score === 3) return candidate
        if (score > quality) {
          best = candidate
          quality = score
        }
      } catch {
        continue
      }
    }
    return best
  }
  let data: LyricsData | undefined = (await first(songFileExtensions)) ?? (await first([legacyLyric]))
  signal?.throwIfAborted()
  // Choose the main clock first. Companion files also work with embedded lyrics.
  if (embedded && (!data || lyricQuality(data) < 3)) {
    const tag = await embedded()
    if (tag && (!data || lyricQuality(tag) > lyricQuality(data))) data = tag
  }
  if (!data || data.graphic) return data
  const [trans, roman, kana] = await Promise.all([
    data.translation
      ? undefined
      : first([...sidecarExtensions.map((ext) => 'trans.' + ext), 'translation.lrc', 't.lrc']),
    data.roman
      ? undefined
      : first([...sidecarExtensions.map((ext) => 'roma.' + ext), 'roman.lrc', 'romaji.lrc']),
    data.kana ? undefined : first([...sidecarExtensions.map((ext) => 'kana.' + ext), 'furigana.lrc'])
  ])
  return {
    ...data,
    translation: data.translation || trans?.lyric,
    kana: data.kana || kana?.lyric,
    roman: data.roman || roman?.lyric
  }
}
