import { readFile, readdir, stat, lstat } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import {
  captionEncodings,
  interchange,
  legacyLyric,
  lyricExtensions,
  manualLyrics,
  songExtensions
} from '../../shared/lyricFiles'
import { captionFile } from './captionFile'
import { convert, encodedCaptions } from './captionEngine'
import { decodeLyrics, documentLimit, lyricQuality } from './decodeLyrics'
import { asLyrics, midiLyrics } from './extraText'
import { karaokeImport } from './karaokeImports'
import { jamendo, sibling } from './karaokeTracks'
import { decodeSongText as decode } from './lyricEncoding'
import type { LyricsData } from './lyricFormats'
import { companionFiles, joinTracks } from './lyricCompanions'
import { bookText } from './songBooks'

export { decodeLyrics, lyricQuality, lyricExtensions }
// 仅供导入的扩展名不能加入下载后缀允许清单。
export const songFileExtensions = [...songExtensions, ...manualLyrics, 'yaml', 'yml', legacyLyric]

type ImportTiming = {
  fps?: number
  encoding?: string
  pjsFrames?: boolean
  holdSeconds?: number
  anchorEnd?: boolean
}
async function readDocument(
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
        if ((await lstat(path).catch(() => undefined))?.isFile()) return readDocument(path, signal, options)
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
  // 导入覆盖不得合并原生声部或注解轨。
  const content =
    encoding === 'auto' || !captions || ['mid', 'kar', 'midi'].includes(format)
      ? buffer
      : Buffer.from(new TextDecoder(encoding).decode(buffer))
  let original: LyricsData | undefined
  // 合集不能落入通用字幕读取器，避免将其他歌曲文本写进所选曲目的来源。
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
  // 通用文档读取器能恢复文本但可能遗漏工程时钟，仅对疑似带时间轴的文档限量探测字幕引擎。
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

async function nearby(stem: string, signal?: AbortSignal, preference = '', options?: ImportTiming) {
  const dir = dirname(stem), base = basename(stem).toLowerCase()
  const names = new Map<string, string>()
  const files = await readdir(dir, { withFileTypes: true }).catch(() => undefined)
  for (const file of files ?? []) {
    if (!file.isFile()) continue
    const name = file.name.toLowerCase()
    if (!name.startsWith(base)) continue
    const tail = name.slice(base.length)
    if (tail.startsWith('.') && !tail.startsWith('._qm')) names.set(tail.slice(1), file.name)
    else if (/^_qm(?:roma|ts)?\.qrc$/.test(tail)) names.set(tail, file.name)
  }
  async function first(suffixes: string[], preferTimed = false) {
    let best: LyricsData | undefined
    let quality = 0
    for (const suffix of suffixes) {
      signal?.throwIfAborted()
      const filename = names.get(suffix)
      if (files && !filename) continue
      try {
        const candidate = await readDocument(filename ? join(dir, filename) : stem + '.' + suffix, signal, options)
        const score = lyricQuality(candidate)
        if (score === 3 || (preferTimed && score === 2)) return candidate
        if (score > quality) {
          best = candidate
          quality = score
        }
      } catch {
        signal?.throwIfAborted()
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
  async function complete(data: LyricsData, qq = false) {
    if (data.graphic) return data
    const tracks = companionFiles(names.keys(), qq)
    const [translation, roman, kana] = await Promise.all([
      ordered(tracks.translation), ordered(tracks.roman), ordered(tracks.kana)
    ])
    signal?.throwIfAborted()
    return joinTracks(data, { translation: translation?.lyric, roman: roman?.lyric, kana: kana?.lyric })
  }
  return { first, ordered, complete }
}

// 明确选中的文件始终为主轨。自动搜索和手动选择共享配套命名，配套文件本身不递归查找。
export async function readLyrics(file: string, signal?: AbortSignal, options: ImportTiming = {}, title = '') {
  const data = await readDocument(file, signal, options, title)
  if (data.graphic) return data
  const qq = /_qm\.qrc$/i.test(file)
  const stem = file.replace(/(?:_qm\.qrc|\.(?:amll\.(?:ttml|json)|lyricsfile\.ya?ml|[^./\\]+))$/i, '')
  if (!stem || stem === file || !basename(stem)) return data
  return (await nearby(stem, signal, '', options)).complete(data, qq)
}

export async function sidecar(
  path: string,
  signal?: AbortSignal,
  embedded?: () => Promise<LyricsData | undefined>,
  preference = ''
) {
  const stem = path.slice(0, path.length - extname(path).length)
  const { ordered, first, complete } = await nearby(stem, signal, preference)
  let data: LyricsData | undefined = await ordered(['amll.ttml', 'amll.json', ...songExtensions])
  let paired = false
  if (!data || lyricQuality(data) < 2) {
    const qq = await first(['_qm.qrc'])
    if (qq && (!data || lyricQuality(qq) > lyricQuality(data))) {
      data = qq
      paired = true
    }
  }
  if (!data || lyricQuality(data) < 2) {
    const legacy = await first([legacyLyric])
    if (legacy && (!data || lyricQuality(legacy) > lyricQuality(data))) data = legacy
  }
  signal?.throwIfAborted()
  // 先选主时间轴，内嵌歌词也可搭配外置文件。
  if (embedded && (!data || lyricQuality(data) < (preference ? 2 : 3))) {
    const tag = await embedded()
    if (tag && (!data || lyricQuality(tag) > lyricQuality(data))) data = tag
  }
  return data ? complete(data, paired && data.format === 'qrc') : undefined
}
