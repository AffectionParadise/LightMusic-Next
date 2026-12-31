import { ms, enhanced, cues, published, subtitle, vocalAss } from './subtitleTiming'
import {
  type Cue,
  unwrapTrack,
  lyricsfile,
  yamlData,
  youtubeXml,
  timedJson,
  colorLyrics
} from './structuredLyrics'
import { songbook } from './openLyrics'
import { load } from 'cheerio'
import {
  normalizeTimed,
  type LyricsData,
  lizhiLyrics,
  kugouLyrics,
  kuwoLyrics,
  kuwoText,
  miguDocument,
  qqLyrics,
  qrcText
} from './lyricFormats'
import { netEaseLyric } from '../../core/neteaseLyrics'
import { textQuality } from '../../core/lyricText'
import { rowsOf } from '../media/remote'
import { inlineRuby, normalizeClocks, lrcTracks } from './lrcAttachments'
import { packedSong, musicXml, singStar, happyLyrics, scoreText, singingGame } from './scoreLyrics'
import { karaFun, wyTracks, builder } from './karaokeProject'
import { rhythmica, powerKaraoke } from './legacyKaraoke'
import { emk } from './karaokeTracks'
import { midiLyrics, extraText, asLyrics } from './extraText'
import { vividLyrics, editorProject, karaokeImport } from './karaokeImports'
import { guitarPro, karaokeEdn, cdgProject, humdrum, noteworthy } from './scoreImports'
import { bookBinary, bookText } from './songBooks'
import {
  binarySingingExtensions,
  singingExtensions,
  vocalExtensions,
  interchange
} from '../../shared/lyricFiles'
import { binarySinging } from './binarySinging'
import { vocalProject } from './vocalProjects'
import { singingImport, openSvip } from './singingImports'
import { voisona, deepVocal } from './binaryVocals'
import { decodeSongText as decode } from './lyricEncoding'
import { inflateSync } from 'node:zlib'
import { foliaDocument } from './foliaDocument'
import { awlrcTracks } from './awlrc'
import { lrc2 } from './lrc2'
import { lyricsNext, jsonImport } from './richImports'
import { ttml } from './ttml'
import { alignedLyrics, sonicLayer } from './alignmentImports'
import { lddcJson } from './lddc'
import { advancedLrc } from './advancedLrc'
import { labLyrics } from './labLyrics'
import { amllJson, musicNotation, musicLyrics } from './amllLyrics'

const limit = 4000000
export const documentLimit = (ext: string) => (ext === 'rlf' ? 32000000 : limit)

function lrc(raw: string) {
  if (!/<\d+:\d+/.test(raw)) return raw
  const rows = raw.split('\n'),
    times = rows.map((row) => ms(row.match(/^\[([\d:.]+)\]/)?.[1]))
  return rows
    .map((row, i) => (Number.isFinite(times[i]) ? enhanced(row, times[i], times[i + 1]) : row))
    .join('\n')
}

// KSC 包含多条 karaoke.add(a,b,text,durations) 语句，仅解析引号中的数据，严禁执行歌词文件中的代码。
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
    // UNSYNCED 导出常将所有 startTimeMs 写成零。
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
  // sidecar() 优先选择真实时间轴，其次是可读文本，卡拉 OK 容器同理。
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
  if (ext === 'fia' || (raw.startsWith('{') && /"format"\s*:\s*"folia-lyricdata"/.test(raw)))
    return foliaDocument(raw)
  if (['lrc', 'awlrc', 'txt', 'lrcx'].includes(ext)) {
    const container = awlrcTracks(raw, lyricTextTrack)
    if (container) return container
  }
  if (
    ext === 'lrc2' ||
    ((ext === 'lrc' || ext === 'txt') &&
      /^\[lrc(?: version)?:\s*2(?:\.0)?\]/im.test(raw) &&
      /<\d+:\d\d/.test(raw))
  )
    return lrc2(raw)
  if (ext === 'lab') return labLyrics(raw)
  if (ext === 'svl') return sonicLayer(raw)
  if (['alrc', 'lrc', 'txt'].includes(ext)) {
    const advanced = advancedLrc(raw)
    if (advanced) return advanced
  }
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
  // 一行转录稿可连续写入多个“时分秒 + 空格 + 正文”。在日文卡拉 OK 百分秒识别前处理。
  if (ext === 'txt' && /^\[\d\d:[0-5]\d:[0-5]\d\][ \t]/.test(raw) && !raw.includes('\n')) {
    const marks = [...raw.matchAll(/(?:^|[ \t])\[(\d\d:[0-5]\d:[0-5]\d)\][ \t]+/g)]
    if (marks.length > 1 && marks.length <= 50000) {
      const parts = marks.map((m, i) => ({
        start: ms(m[1]), end: NaN, text: raw.slice(m.index + m[0].length, marks[i + 1]?.index).trim()
      }))
      if (parts.every((part, i) => part.text && part.start > (parts[i - 1]?.start ?? -1))) return cues(parts)
    }
  }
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
      const imported = lddcJson(data) ?? alignedLyrics(data) ?? jsonImport(data, ext)
      if (imported) return imported
    }
    if (typeof data?.lyricsfile === 'string') {
      try {
        const document = published(lyricsfile(yamlData(data.lyricsfile)))
        if (lyricQuality(document) > 1 || !data.syncedLyrics) return document
      } catch {
        /* 可选的 Lyricsfile 损坏时仍可能有 syncedLyrics。 */
      }
    }
    if (Array.isArray(data) && data.length && data.every((v) => typeof v === 'string'))
      return { lyric: data.join('\n') }
    const colored = colorLyrics(data)
    if (colored) return colored
    const rows = timedJson(data?.message?.body?.richsync ?? data)
    if (rows.some((r) => r.text.trim() && Number.isSafeInteger(r.start))) return published(rows)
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
      return vocalAss(raw) ?? subtitle(raw, true)
    case 'json':
      return jsonLyrics(raw)
    case 'lrcx': {
      const parsed = /\[kuwo:|<\d+,-\d+>/.test(raw) ? kuwoText(raw) : lrcTracks(lrc(raw))
      return { ...parsed, sourceText: raw }
    }
    case 'lrc':
    case 'awlrc':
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

export function lyricQuality(data: LyricsData) {
  if (data.graphic) return 2
  return textQuality(data.lyric)
}
