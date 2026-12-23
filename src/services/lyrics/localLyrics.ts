import { readFile, readdir, stat, lstat } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { load } from 'cheerio'
import { deepVocal, voisona } from './binaryVocals'
import { builder, karaFun, wyTracks } from './karaokeProject'
import { inflateSync } from 'node:zlib'
import { vocalProject } from './vocalProjects'
import { captionFile } from './captionFile'
import {
  captionEncodings,
  vocalExtensions,
  manualLyrics,
  singingExtensions,
  binarySingingExtensions
} from '../../shared/lyricFiles'
import { binarySinging } from './binarySinging'
import { guitarPro, humdrum, noteworthy, cdgProject, karaokeEdn } from './scoreImports'
import { bookText, bookBinary } from './songBooks'
import { singingImport, openSvip } from './singingImports'
import { karaokeImport, vividLyrics, editorProject } from './karaokeImports'
import { powerKaraoke, rhythmica } from './legacyKaraoke'
import { emk, jamendo, sibling } from './karaokeTracks'
import { jsonImport, lyricsNext } from './richImports'
import { lrc2 } from './lrc2'
import { decodeSongText as decode } from './lyricEncoding'
import {
  songbook,
  lyricsfile,
  yamlData,
  timedJson,
  unwrapTrack,
  youtubeXml,
  type Cue
} from './structuredLyrics'
import { inlineRuby, lrcTracks, normalizeClocks, separateLanguages } from './lrcAttachments'
import { timedPart, type Line } from '../../core/lyrics'
import { textQuality } from '../../core/lyricText'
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

import { rowsOf } from '../media/remote'
import { amllJson, musicLyrics, musicNotation } from './amllLyrics'
import { happyLyrics, singStar, musicXml, packedSong, scoreText, singingGame } from './scoreLyrics'
import { convert, encodedCaptions } from './captionEngine'
import { asLyrics, extraText, midiLyrics } from './extraText'
import {
  legacyLyric,
  lyricExtensions,
  interchange,
  sidecarExtensions,
  songExtensions
} from '../../shared/lyricFiles'
export { lyricExtensions }
// Import-only extensions never enter the download suffix allowlist.
export const songFileExtensions = [...songExtensions, ...manualLyrics, 'yaml', 'yml', legacyLyric]

const limit = 4000000
const documentLimit = (ext: string) => (ext === 'rlf' ? 32000000 : limit)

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

function cues(rows: Cue[]): LyricsData {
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

// A text-only publication is valid, but must never receive a synthetic
// zero timestamp from a numeric default in the provider payload.
function published(rows: Cue[]): LyricsData {
  if (rows.some((row) => Number.isSafeInteger(row.start))) return cues(rows)
  return { lyric: rows.map((row) => row.text).join('\n') }
}

function enhanced(text: string, start: number, end: number) {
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

// TTML presents absolute clock times in most music files. Keep the whitespace
// between syllables, excluding annotations from the sung line.
function ttml(raw: string) {
  const prefix = raw.match(/<([\w.-]+):tt[\s>]/)?.[1]
  const xml = prefix
    ? raw.replace(/(<\/?)([\w.-]+):(tt|body|div|p|span|br)(?=[\s/>])/g, (all, open, name, element) =>
        name === prefix ? open + element : all
      )
    : raw
  const $ = load(xml, { xml: true }),
    rows: Cue[] = []
  const root = $.root().children().first()
  const parameter = (key: string) => root.attr('ttp:' + key) || root.attr(key)
  const number = (key: string, fallback: number) => {
    const v = Number(parameter(key))
    return v > 0 && Number.isFinite(v) ? v : fallback
  }
  const [num, den] = (parameter('frameRateMultiplier') || '1 1').trim().split(/\s+/).map(Number)
  const fps = number('frameRate', 30) * (num > 0 && den > 0 ? num / den : 1)
  const parts = number('subFrameRate', 1)
  const ticks = number('tickRate', parameter('frameRate') ? fps * parts : 1)
  function clock(value?: string) {
    const f = value?.match(/^(\d+):(\d{2}):(\d{2}):(\d+)(?:\.(\d+))?$/)
    if (f)
      return Math.round(
        (+f[1] * 3600 + +f[2] * 60 + +f[3] + (+f[4] + Number(f[5] || 0) / parts) / fps) * 1000
      )
    const u = value?.match(/^(\d+(?:\.\d+)?)([ft])$/)
    return u ? Math.round((+u[1] * 1000) / (u[2] === 'f' ? fps : ticks)) : ms(value)
  }
  const paragraphs = $('body p, body tt\\:p, tt\\:body tt\\:p')
  // Containers establish a local clock. Music exports also use absolute
  // syllable times inside paragraphs and independent backing pickups.
  function resolveTimes(node: typeof paragraphs, origin: number, level: number, inherited: boolean) {
    if (level > 64) throw Error('Nested TTML')
    const seq = node.attr('timeContainer') === 'seq'
    const children = node.children('body,div,p,span')
    const inVoice = node.is('p,span')
    const onset = children.filter('[begin]').first().attr('begin')
    const relative =
      !inVoice ||
      seq ||
      !!(
        onset &&
        /^[\d.]+(?:ms|s|f|t)$/.test(onset) &&
        clock(onset) < origin &&
        !children.is('[ttm\\:role],[role]') &&
        !node.attr('itunes:key')
      )
    let cursor = origin,
      last = origin
    for (const el of children.toArray()) {
      const child = $(el)
      const base = seq ? cursor : relative ? origin : 0
      const begin = clock(child.attr('begin')),
        end = clock(child.attr('end')),
        duration = clock(child.attr('dur'))
      const timed = Number.isFinite(begin)
      const start = timed ? base + begin : seq ? cursor : origin
      const stop = Number.isFinite(end) ? base + end : start + duration
      if (
        timed ||
        (child.is('p') && (seq || inherited || Number.isFinite(duration))) ||
        (seq && child.is('span'))
      )
        child.attr('begin', start + 'ms')
      if (Number.isFinite(stop)) child.attr('end', stop + 'ms')
      const nested = resolveTimes(child, start, level + 1, inherited || timed || seq)
      cursor = Number.isFinite(stop) ? stop : nested
      last = Math.max(cursor, last)
    }
    return last
  }
  resolveTimes(root, 0, 0, false)
  const chinese = (node: typeof paragraphs) =>
    /^zh(?:-|$)/i.test(node.attr('xml:lang') || node.parents('[xml\\:lang]').first().attr('xml:lang') || '')
  const extra = new Map<string, Partial<Record<'sub' | 'roman', typeof paragraphs>>>()
  $('[for]').each((_, el) => {
    const key = $(el).attr('for')!
    const pair = extra.get(key) ?? {}
    const type = $(el).parents().is('transliterations,transliteration,romanizations') ? 'roman' : 'sub'
    if (!pair[type] || chinese($(el))) pair[type] = $(el)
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
    if (!Number.isSafeInteger(start)) {
      const text = node.text().replace(/\s+/g, ' ').trim()
      if (!text) return
      const voice: Line = { time: -1, text, words: [] }
      return { voice, start: NaN, end: NaN, text }
    }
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
        if (base && /^[\p{L}\p{M} '’.-]+$/u.test(reading)) ruby.push({ base, reading })
      })
      let kana: string | undefined
      node.find('*').each((_, child) => {
        const annotation = $(child)
        const role = roleOf(annotation)
        if (/kana|furigana/i.test(role)) kana = annotation.remove().text().trim()
        else if (/roman|translit/i.test(role)) pair.roman = annotation.remove()
        else if (/translat/i.test(role)) {
          if (!pair.sub || chinese(annotation)) pair.sub = annotation
          annotation.remove()
        }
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
  return {
    ...cues(rows),
    rawTtml: raw,
    voices: voices.some((v) => v.time < 0) ? voices : voices.sort((a, b) => a.time - b.time)
  }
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
const graphemes = new Intl.Segmenter()
function karaoke(raw: string) {
  const rows: Cue[] = []
  for (const line of raw.split('\n')) {
    const match = line.match(
      /karaoke\.add\s*\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*,\s*['"](.*?)['"]\s*,\s*['"]([\d,\s]*)['"]/i
    )
    if (!match) continue
    const [, from, to, original, times] = match
    const parts = original
      .split(/(\[[^\]]+\])/)
      .flatMap((piece) =>
        piece.startsWith('[') && piece.endsWith(']')
          ? [piece.slice(1, -1)]
          : Array.from(graphemes.segment(piece), (x) => x.segment)
      )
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
    if (Number.isFinite(start) && rows.length && !Number.isFinite(rows[rows.length - 1].end))
      rows[rows.length - 1].end = start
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
  const array = Array.isArray(data) ? data : (data?.lyrics ?? data?.lines ?? data?.data?.lines)
  const list = data?.lrclist ?? data?.data?.lrclist
  const body = data?.message?.body
  const containers = [
    data,
    data?.data,
    body?.subtitle,
    body?.lyrics,
    data?.lyric,
    data?.lyric?.translations
  ].filter(Boolean)
  const track = data?.lyrics?.syncType ? data.lyrics : data
  function best(keys: string[], initial = '') {
    let value = initial
    let quality = textQuality(initial)
    for (const container of containers) {
      for (const key of keys) {
        if (quality === 3) return value
        const raw = container[key]?.lyric ?? container[key]
        if (typeof raw !== 'string' || !raw.trim()) continue
        const candidate = lyricTextTrack(unwrapTrack(raw))
        const score = textQuality(candidate)
        if (score > quality) {
          value = candidate
          quality = score
        }
      }
    }
    return value || undefined
  }
  let rows = ''
  if (Array.isArray(array) && array.length && array.every((v) => typeof v === 'string'))
    rows = array.join('\n')
  else if (typeof track?.syncType === 'string' && Array.isArray(track.lines)) {
    // UNSYNCED exports commonly put "0" in every startTimeMs field.
    const synced = track.syncType === 'LINE_SYNCED' || track.syncType === 'SYLLABLE_SYNCED'
    rows = lizhiLyrics({
      lines: rowsOf(track.lines.slice(0, 50000)).map(({ words, startTimeMs }) => {
        const ms =
          typeof startTimeMs === 'string' && /^\d+$/.test(startTimeMs) ? Number(startTimeMs) : startTimeMs
        return { text: words, time: synced && typeof ms === 'number' && ms >= 0 ? ms / 1000 : undefined }
      })
    })
  } else if (Array.isArray(data?.lines) || Array.isArray(data?.data?.lines)) rows = lizhiLyrics(data)
  if (!textQuality(rows) && Array.isArray(list))
    rows = lizhiLyrics({ lines: list.map((l) => ({ time: l?.time, text: l?.lineLyric })) })
  const lyric = best(
    [
      'yrc',
      'klyric',
      'lxlyric',
      'lyric',
      'lrc',
      'syncedLyrics',
      'subtitles',
      'content',
      'subtitle_body',
      'lyrics',
      'plain',
      'plainLyrics',
      'lyrics_body'
    ],
    rows
  )
  if (!lyric) throw Error('Invalid lyrics')
  return {
    lyric,
    translation: best(['ytlrc', 'tlyric', 'tlyricContent', 'translation', 'trans', 'cn', 'zh']),
    kana: best(['kana', 'furigana']),
    roman: best(['roma', 'yromalrc', 'romalrc', 'rlyric', 'roman'])
  }
}

export async function decodeLyrics(buf: Buffer, ext: string): Promise<LyricsData> {
  const format = ext.toLowerCase().replace(/^\./, '')
  const result = await decodeDocument(buf, format)
  if (result.graphic) return result
  inlineRuby(result)
  if (!result.lyric.trim()) throw Error('Empty lyrics')
  // Rank readable text below a real timeline in sidecar(), including karaoke containers.
  if (!lyricQuality(result)) throw Error('No lyric text')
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
  if (ext === 'kfn' && buf.length <= 32000000) return karaFun(buf)
  if (!buf.length || buf.length > documentLimit(ext)) throw Error('Invalid lyric size')
  if (ext === 'rlf') return rhythmica(buf)
  if (ext === 'pk2') return powerKaraoke(buf)
  if (ext === 'emk') {
    const entry = emk(buf)
    return midiLyrics(entry.midi, entry)
  }
  if (ext === 'vl') return vividLyrics(buf)
  if (['gp', 'gp4', 'gp5', 'gpx'].includes(ext)) return guitarPro(buf, ext)
  if (['pro', 'song', 'sbsong', 'wsg', 'wow-song', 'ews'].includes(ext)) {
    const b = bookBinary(buf, ext)
    if (b) return b
  }
  if (binarySingingExtensions.includes(ext)) return binarySinging(buf, ext)
  if (ext === 'ccst') return vocalProject(buf, ext)
  if (singingExtensions.includes(ext)) return singingImport(buf, ext)
  if (ext === 'kleproj') return editorProject(buf)
  if (buf.toString('ascii', 0, 4) === 'krc1') return kugouLyrics(buf.toString('base64'))
  if (buf.toString('ascii', 0, 10).toLowerCase() === 'tp=content') return kuwoLyrics(buf)
  if (ext === 'tssln') return voisona(buf)
  if (ext === 'dv' && buf.toString('ascii', 0, 8) === 'SHARPKEY') return deepVocal(buf)
  if (vocalExtensions.includes(ext)) return vocalProject(buf, ext)
  if (ext === 'mxl') return musicXml(decode(packedSong(buf, false)))
  if (['mid', 'midi', 'kar', 'rmi', 'vsq'].includes(ext)) return midiLyrics(buf)
  if (ext === 'hrc' && buf[0] === 0x78) buf = inflateSync(buf, { maxOutputLength: limit })
  let raw = decode(buf).replace(/\r\n?/g, '\n').trim()
  if (
    ext === 'lrc2' ||
    ((ext === 'lrc' || ext === 'txt') &&
      /^\[lrc(?: version)?:\s*2(?:\.0)?\]/im.test(raw) &&
      /<\d+:\d\d/.test(raw))
  )
    return lrc2(raw)
  if (ext === 'edn') return karaokeEdn(raw)
  if (ext === 'toml') return cdgProject(raw)
  if (ext === 'krn' || ext === 'hum') return humdrum(raw)
  if (ext === 'nwctxt') return noteworthy(raw)
  const songText = bookText(raw, ext)
  if (songText) return songText
  if (ext === 'lrcn' || (['txt', 'lrc'].includes(ext) && /^\[Lyrics Next\]$/im.test(raw)))
    return lyricsNext(raw)
  if (ext === 'sxf' || ext === 'jams' || (ext === 'alrc' && raw.startsWith('{'))) {
    const doc = jsonImport(JSON.parse(raw), ext)
    if (!doc) throw Error('Unrecognized lyric document')
    return doc
  }
  if (ext === 'csv' && /^word_start,word_end,line_end/.test(raw)) throw Error('Missing word list')
  const imported = karaokeImport(raw, ext)
  if (imported) return imported
  if (ext === 'txt' && /^\[\d+:\d\d:\d\d\.\d\d\].+\[\d+:\d\d:\d\d\.\d\d\]$/m.test(raw)) {
    const clock = (v: string) => ms(v.slice(0, -3)) + Number(v.slice(-2)) * 40
    const rows = Array.from(
      raw.matchAll(/^\[(\d+:\d\d:\d\d\.\d\d)\](.+)\[(\d+:\d\d:\d\d\.\d\d)\]$/gm),
      ([, from, text, to]) => ({ start: clock(from), end: clock(to), text })
    )
    return cues(rows)
  }
  if (['lrc', 'lrcx', 'elrc', 'txt', 'lml'].includes(ext)) raw = normalizeClocks(raw)
  if (!raw || raw.includes('\0')) throw Error('Invalid text')
  if (
    ['itt', 'tt', 'ismt', 'amll', 'ttml', 'xml', 'dfxp', 'txt', 'lrc'].includes(ext) &&
    /<(?:[\w.-]+:)?tt[\s>]/i.test(raw)
  )
    return ttml(raw)
  if (
    ['yaml', 'yml', 'lyricsfile.yaml', 'lyricsfile.yml'].includes(ext) ||
    (ext === 'txt' && /^version:\s*['"]?1/m.test(raw) && /^(?:lines|plain):/m.test(raw))
  )
    return published(lyricsfile(yamlData(raw)))
  if ((ext === 'xml' || ext === 'srv3') && /<timedtext\b/i.test(raw) && /<s\b[^>]*\bt=/.test(raw))
    return cues(youtubeXml(raw))
  if (/^wy\.(?:lrc|dlrc)\(/im.test(raw)) return wyTracks(raw)
  if (ext === 'kdtx') {
    if (/^\[kuwo:|<\d+,-\d+>/m.test(raw)) return kuwoText(raw)
    if (/^\[\d+[:,]\d+/m.test(raw)) return { lyric: lyricTextTrack(raw) }
    throw Error('Unrecognized Kuwo export')
  }
  if (['json', 'json3', 'bcc', 'lrcwy'].includes(ext)) {
    if (ext === 'json' && /^\{[^\n]+\}\s*\n\s*\{/.test(raw)) {
      const rows = extraText(raw, 'jsonl')
      if (rows.length) return asLyrics(rows)
    }
    const data = JSON.parse(raw)
    if (ext === 'json') {
      if (Array.isArray(data?.TrackList) && Array.isArray(data?.SongTempoList)) return openSvip(data)
      const imported = jsonImport(data, ext)
      if (imported) return imported
    }
    if (typeof data?.lyricsfile === 'string') {
      try {
        const document = published(lyricsfile(yamlData(data.lyricsfile)))
        if (lyricQuality(document) > 1 || !data.syncedLyrics) return document
      } catch {
        /* A malformed optional Lyricsfile can still have syncedLyrics. */
      }
    }
    if (Array.isArray(data) && data.length && data.every((v) => typeof v === 'string'))
      return { lyric: data.join('\n') }
    const rows = timedJson(data?.message?.body?.richsync ?? data)
    if (
      rows.some((r) => r.text.trim() && Number.isSafeInteger(r.start)) ||
      ((data?.lyrics?.syncType ?? data?.syncType) === 'UNSYNCED' && rows.length)
    )
      return published(rows)
    const text = unwrapTrack(data?.lyrics ?? data?.lyric?.content ?? data?.lyric)
    if (/<(?:[\w.-]+:)?tt[\s>]/i.test(text)) return ttml(text)
    if (typeof data?.content === 'string' && /^a3JjM/.test(data.content)) return kugouLyrics(data.content)
    if (ext === 'lrcwy') return jsonLyrics(raw)
  }
  if (ext === 'amll' || (ext === 'json' && raw.includes('"words"'))) {
    const data = amllJson(raw)
    if (data) return data
    if (ext === 'amll') throw Error('Unsupported AMLL lyrics')
  }
  const notation = ext === 'lrc' || ext === 'txt' ? musicNotation(raw) : ext
  const parsed = notation && musicLyrics(raw, notation)
  if (parsed) return parsed
  if (ext === 'xml' && /<song\b/.test(raw)) {
    const book = songbook(raw)
    if (book) return book
  }
  if (
    ['crd', 'pro', 'chord'].includes(ext) &&
    !/^\s*\{(?:t|title|artist|start_of_chorus)[:}]|\[[A-G][^\]\n]{0,20}\]/im.test(raw)
  )
    throw Error('Not a chord chart')
  if (ext === 'kbp') return builder(raw)
  if (ext === 'xml' && /<MELODY\b/i.test(raw)) return singStar(raw)
  if (ext === 'hrc' || /^haplayer\.lrc\(/im.test(raw)) return happyLyrics(raw)
  if (ext === 'musicxml' || (ext === 'xml' && /<score-(?:partwise|timewise)\b/i.test(raw)))
    return musicXml(raw)
  if (
    (ext === 'txt' && /^\{(?:title|t|artist|subtitle|start_of_chorus):/im.test(raw)) ||
    ['cho', 'chopro', 'chordpro', 'crd', 'chord', 'pro', 'abc', 'ly', 'mei'].includes(ext)
  )
    return scoreText(raw, ext)
  if (ext === 'txt' && /^#BPM:/im.test(raw) && /^[:*RF]\s+-?\d+/m.test(raw)) return singingGame(raw)
  if (ext === 'wsrt') return subtitle(raw, false)
  if (interchange.includes(ext) || ['json', 'xml', 'txt'].includes(ext)) {
    const rows = extraText(raw, ext, 25, false, true)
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
      return sami(raw.replace(/<AVDicPlayer_[^\s>]+/gi, '<sync'))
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
      const parsed = /\[kuwo:|<\d+,-\d+>/.test(raw) ? kuwoText(raw) : lrcTracks(lrc(raw))
      return { ...parsed, sourceText: raw }
    }
    case 'lrc':
    case 'yrc':
      if (/^\[language:/im.test(raw) && /^\[\d+,\d+\].*<\d+,-?\d+,\d+>/m.test(raw))
        return kugouLyrics(Buffer.from(raw).toString('base64'))
      return lrcTracks(lyricTextTrack(raw))
    case 'krc':
      return kugouLyrics(Buffer.from(raw).toString('base64'))
    case 'mrc': {
      if (!raw.startsWith('[') && !/^[a-f0-9]+$/i.test(raw)) return { lyric: lrc(raw) }
      const sourceText = miguDocument(raw)
      return { lyric: normalizeTimed(sourceText, true), sourceText }
    }
    case 'qrc':
    case 'xml':
    case 'dfxp':
    case 'ttml': {
      if (/<(?:tt:)?tt[\s>]/i.test(raw)) return ttml(raw)
      if (/LyricContent\s*=/.test(raw)) {
        const $ = load(raw, { xml: true })
        const [lyric, translation, roman] = $('[LyricContent]')
          .toArray()
          .map((el) => lyricTextTrack($(el).attr('LyricContent') || ''))
        if (lyric) return { lyric, translation, roman }
      }
      if (/<content>/i.test(raw)) return qqLyrics(raw)
      if (/^[0-9a-f]+$/i.test(raw)) return { lyric: await qrcText(raw) }
      if (raw.startsWith('[')) return { lyric: normalizeTimed(raw, true) }
      if (ext === 'qrc' && !raw.startsWith('<')) return { lyric: lrc(raw) }
      throw Error('Unsupported lyrics')
    }
    default:
      return { lyric: lrc(raw) }
  }
}

type ImportTiming = {
  fps?: number
  encoding?: string
  pjsFrames?: boolean
  holdSeconds?: number
  anchorEnd?: boolean
}
export async function readLyrics(
  file: string,
  signal?: AbortSignal,
  options: ImportTiming = {},
  title = ''
): Promise<LyricsData> {
  const info = await stat(file)
  const format = extname(file).slice(1).toLowerCase()
  const maxBytes =
    format === 'zip' || format === 'kfn' ? 32000000 : format === 'cdg' ? 12000000 : documentLimit(format)
  if (!info.isFile() || info.size > maxBytes) throw Error('Invalid lyrics file')
  const buffer = await readFile(file, { signal })
  if (['db', 'sqlite', 'ewsx', 'mdb'].includes(format)) {
    const { songDatabase, accessBook } = await import('./bookDatabase')
    let companion: Buffer | undefined
    if (format === 'db' && /^Songs\.db$/i.test(basename(file)))
      companion =
        buffer.readUInt16LE(2) === 2048
          ? await sibling(file, 'MB', signal)
          : await sibling(join(dirname(file), 'SongWords.db'), 'db', signal)
    const lyrics =
      format === 'mdb' ? await accessBook(buffer, title) : songDatabase(buffer, format, title, companion)
    return { ...lyrics, format, sourceText: lyrics.lyric }
  }
  if (
    format === 'csv' &&
    /^word_start,word_end,line_end/.test(buffer.toString('utf8', 0, 50).replace(/^\uFEFF/, ''))
  ) {
    const list = (await sibling(file, 'words.txt', signal)) ?? (await sibling(file, 'txt', signal))
    const data = jamendo(decode(buffer), list)
    return { ...data, format, sourceText: data.lyric }
  }
  if (['lyr', 'cur', 'mid', 'midi', 'txt'].includes(format)) {
    const midi = format === 'mid' || format === 'midi'
    const rhythm = format === 'txt' && /^midi\s*=\s*[GBRD][1-4]\s*$/im.test(buffer.toString('utf8', 0, 128))
    if (midi || format !== 'txt' || rhythm) {
      const mid = midi
        ? buffer
        : ((await sibling(file, 'mid', signal)) ?? (await sibling(file, 'midi', signal)))
      if (!mid) throw Error('Missing companion MIDI')
      const cur = format === 'cur' ? buffer : await sibling(file, 'cur', signal)
      const lyr = format === 'lyr' ? buffer : cur && (await sibling(file, 'lyr', signal))
      if (cur && lyr) {
        try {
          const data = midiLyrics(mid, { lyrics: lyr, cursor: cur })
          return { ...data, format, sourceText: data.lyric }
        } catch (e) {
          if (!midi) throw e
        }
      }
      if (!midi && !rhythm) throw Error('Incomplete NCN')
      if (rhythm) {
        const data = midiLyrics(mid, decode(buffer))
        return { ...data, format, sourceText: data.lyric }
      }
    }
  }
  if (encodedCaptions(format, buffer)) {
    const [track] = await convert(file, ['mcc', 'scc'].includes(format) ? 30000 / 1001 : 25, signal)
    if (!track) throw Error('No captions')
    const data = asLyrics(track.cues)
    return { ...data, format, sourceText: data.lyric }
  }
  if (/\.kara\.json$/i.test(file)) {
    const manifest = JSON.parse(decode(buffer))
    let checked = 0
    for (const media of Array.isArray(manifest?.medias) ? manifest.medias.slice(0, 64) : []) {
      for (const track of Array.isArray(media?.lyrics) ? media.lyrics : []) {
        if (++checked > 128) throw Error('Too many karaoke tracks')
        const name = track?.filename
        if (
          typeof name !== 'string' ||
          name.length > 255 ||
          /[\\/:*?"<>|\u0000-\u001f]/.test(name) ||
          !/\.(?:ass|ssa|lrc|srt|vtt|ttml)$/i.test(name)
        )
          continue
        const path = join(dirname(file), name)
        if ((await lstat(path).catch(() => undefined))?.isFile()) return readLyrics(path, signal, options)
      }
    }
    throw Error('No local karaoke track')
  }
  const captions =
    interchange.includes(format) ||
    ['txt', 'xml', 'json', 'smi', 'sami', 'srt', 'vtt', 'ssa', 'ass', 'ttml', 'dfxp', 'lrc'].includes(
      format
    )
  const encoding =
    options.encoding && captionEncodings.includes(options.encoding) ? options.encoding : 'auto'
  const fps = options.fps && options.fps >= 1 && options.fps <= 240 ? options.fps : 25
  // Import overrides must not flatten a native vocal or annotation track.
  const content =
    encoding === 'auto' || !captions || ['mid', 'kar', 'midi'].includes(format)
      ? buffer
      : Buffer.from(new TextDecoder(encoding).decode(buffer))
  let original: LyricsData | undefined
  // A collection must never fall through to a general caption reader or
  // persist another song's text in the selected track's source.
  if (['xml', 'txt', 'json', 'csv', 'tex'].includes(format)) {
    const selected = bookText(decode(content).replace(/\r\n?/g, '\n').trim(), format, title)
    if (selected) return { ...selected, format, sourceText: selected.lyric }
  }
  if (format === 'lrc' && content.includes(124)) {
    const raw = decode(content).replace(/\r\n?/g, '\n').trim()
    if (/^\[[\d.:]+\][^\n|]+\|[^\n|]+/m.test(raw)) {
      for (const ext of ['sm', 'ssc']) {
        const map = await sibling(file, ext, signal)
        if (!map) continue
        const name = decode(map)
          .match(/^#LYRICSPATH:\s*([^;\n]+);/im)?.[1]
          .trim()
        if (name && name.toLowerCase() !== basename(file).toLowerCase()) continue
        const data = karaokeImport(raw, format, true)
        if (data) return { ...data, format, sourceText: raw }
      }
    }
  }
  if (captions && (options.holdSeconds || fps !== 25 || options.pjsFrames)) {
    original = await decodeLyrics(content, format).catch(() => undefined)
  }
  const rich =
    original &&
    (original.voices?.length ||
      original.translation ||
      original.roman ||
      original.kana ||
      lyricQuality(original) === 3)
  if (
    captions &&
    !rich &&
    (options.holdSeconds ||
      (fps !== 25 && ['txt', 'utx', 'sub', 'pjs', 'mpl2'].includes(format)) ||
      (options.pjsFrames && ['pjs', 'mpl2', 'txt'].includes(format)))
  ) {
    const [track] = await captionFile(file, fps, encoding, signal, options.pjsFrames, options).catch(
      () => []
    )
    signal?.throwIfAborted()
    if (track?.cues.length)
      return {
        ...asLyrics(track.cues),
        format,
        sourceText: encoding === 'auto' ? decode(buffer) : new TextDecoder(encoding).decode(buffer)
      }
  }
  let data =
    original ??
    (await decodeLyrics(content, format).catch(async (error) => {
      if (
        !interchange.includes(format) &&
        !['xml', 'json', 'srt', 'vtt', 'ssa', 'ass', 'ttml', 'dfxp'].includes(format)
      )
        throw error
      const [converted] = await convert(file, fps, signal)
      if (!converted) throw error
      return asLyrics(converted.cues)
    }))
  if (data.graphic) return { ...data, format: 'cdg' }
  // Generic document readers can salvage text but miss a project clock.
  // Probe the bounded subtitle engine only for likely timed documents.
  if (
    (lyricQuality(data) === 1 || (format === 'txt' && /^\{QTtext\}/i.test(decode(content)))) &&
    ((format === 'txt' &&
      /(?:\d+[:,;.]\d{2}|^\/\d+|<time=\d+|\d+\t\d+|\d{2} \d{2} \d{2}|\d{4,}|\[\d+\])/.test(
        decode(content)
      )) ||
      ['csv', 'subtitle'].includes(format) ||
      (format === 'xml' && !/<(?:song|(?:[\w.-]+:)?tt)\b/i.test(decode(content))) ||
      (format === 'json' && /"(?:start\w*|inTime|duration|timecode)"/i.test(decode(content))))
  ) {
    const [converted] = await convert(file, fps, signal).catch(() => [])
    signal?.throwIfAborted()
    if (converted?.cues.some((row) => row.text)) data = asLyrics(converted.cues)
  }
  data.format = format === legacyLyric ? undefined : format
  data.sourceText ??=
    (format === 'pro' && content.includes(Buffer.from('{\\rtf'))) ||
    ['vl', 'emk', 'kleproj', ...manualLyrics].includes(format)
      ? data.lyric
      : interchange.includes(format) ||
          ['mxl', 'mscz', 'ppsf', 'kfn', 'vpr', 'rmi', 'hrc', 'tssln', 'vsq'].includes(format)
        ? data.lyric
        : decode(content)
  return data
}

export function lyricQuality(data: LyricsData) {
  if (data.graphic) return 2
  return textQuality(data.lyric)
}

export async function sidecar(
  path: string,
  signal?: AbortSignal,
  embedded?: () => Promise<LyricsData | undefined>,
  preference = ''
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
  async function first(suffixes: string[], preferTimed = false) {
    let best: Awaited<ReturnType<typeof readLyrics>> | undefined
    let quality = 0
    for (const suffix of suffixes) {
      signal?.throwIfAborted()
      const filename = names.get(suffix)
      if (files && !filename) continue
      try {
        const candidate = await readLyrics(filename ? join(dir, filename) : stem + '.' + suffix, signal)
        const score = lyricQuality(candidate)
        if (score === 3 || (preferTimed && score === 2)) return candidate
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
  const order = preference.split(',')
  const rank = (suffix: string) => {
    const format = suffix.startsWith('amll.') || suffix === 'amll' ? 'ttml' : suffix.split('.').at(-1)!
    const index = order.indexOf(format)
    return index < 0 ? order.length : index
  }
  function ordered(suffixes: string[]) {
    if (preference) suffixes.sort((a,b) => rank(a)-rank(b))
    return first(suffixes, !!preference)
  }
  let data: LyricsData | undefined = await ordered(['amll.ttml', 'amll.json', ...songExtensions])
  if (!data || lyricQuality(data) < 2) {
    const legacy = await first([legacyLyric])
    if (legacy && (!data || lyricQuality(legacy) > lyricQuality(data))) data = legacy
  }
  signal?.throwIfAborted()
  // Choose the main clock first. Companion files also work with embedded lyrics.
  if (embedded && (!data || lyricQuality(data) < (preference ? 2 : 3))) {
    const tag = await embedded()
    if (tag && (!data || lyricQuality(tag) > lyricQuality(data))) data = tag
  }
  if (!data || data.graphic) return data
  const [trans, roman, kana] = await Promise.all([
    data.translation
      ? undefined
      : ordered([
          ...sidecarExtensions.map((ext) => 'trans.' + ext),
          'translation.lrc',
          't.lrc',
          't.vtt',
          'tlyric.lrc',
          'zh-hans.lrc',
          'zh-hant.lrc',
          'zh.lrc',
          'en.lrc',
          ...Array.from(names.keys())
            .filter((k) => /^[a-z]{2}(?:-[a-z]{2,4})?\.lrc$/.test(k))
            .sort()
        ]),
    data.roman
      ? undefined
      : ordered([...sidecarExtensions.map((ext) => 'roma.' + ext), 'roman.lrc', 'romaji.lrc', 'romalrc.lrc']),
    data.kana ? undefined : ordered([...sidecarExtensions.map((ext) => 'kana.' + ext), 'furigana.lrc'])
  ])
  return {
    ...data,
    translation: data.translation || trans?.lyric,
    kana: data.kana || kana?.lyric,
    roman: data.roman || roman?.lyric
  }
}
