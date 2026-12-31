import { load } from 'cheerio'
import { timedPart } from '../../core/lyrics'
import { addLanguageText } from './vocalTrack'
import { published } from './subtitleTiming'
import { JSON_SCHEMA, load as yaml } from 'js-yaml'

export type Cue = {
  start: number
  end: number
  text: string
  translation?: string
  roman?: string
  kana?: string
}
type ObjectRow = Record<string, unknown>
export function objects(value: unknown): ObjectRow[] {
  return Array.isArray(value)
    ? value.slice(0, 50000).filter((v) => v && typeof v === 'object' && !Array.isArray(v))
    : []
}
export const cleanText = (v: unknown) => (typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ') : '')
export function yamlData(raw: string) {
  // 歌词文档无需别名、应用类型或合并键。
  if (/(?:^|[\s,[{])(?:[&*][^\s,}\]]+|<<:|!!)/m.test(raw)) throw Error('Invalid YAML reference')
  const value = yaml(raw, { schema: JSON_SCHEMA, maxDepth: 24 })
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid lyrics document')
  return value as ObjectRow
}
const ms = (v: unknown, scale = 1) =>
  (typeof v === 'number' || (typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v))) &&
  Number.isSafeInteger(Math.round(Number(v) * scale)) &&
  Number(v) >= 0
    ? Math.round(Number(v) * scale)
    : NaN
const seconds = (v: unknown) => ms(v, 1000)

export function wordLine(row: Cue, words: Cue[]) {
  if (!words.length || !Number.isSafeInteger(row.start)) return row
  if (words.some((w, i) => !(w.start >= row.start) || (i > 0 && w.start < words[i - 1].start))) return row
  // 识别器的词数组缺少标点和空格时，从转写原文补回。
  let cursor = 0
  const result: string[] = []
  for (const [i, w] of words.entries()) {
    if (!w.text) continue
    const stop = w.end > w.start ? w.end : (words[i + 1]?.start ?? row.end)
    const index = row.text.indexOf(w.text, cursor)
    if (row.text && index < 0) return row
    if (index > cursor) result.push(row.text.slice(cursor, index))
    result.push('<' + (w.start - row.start) + ',' + (stop > w.start ? stop - w.start : 0) + '>' + w.text)
    cursor = index + w.text.length
  }
  return { ...row, text: result.join('') + row.text.slice(cursor) }
}

export function lyricsfile(data: ObjectRow) {
  if (!/^1(?:\.\d+)?$/.test(String(data.version)) || data.instrumental === true)
    throw Error('Unsupported Lyricsfile')
  if (!objects(data.lines).length && typeof data.plain === 'string')
    return data.plain.split(/\r?\n/).map((text) => ({ text, start: NaN, end: NaN }))
  const point = (w: ObjectRow) => ({ start: ms(w.start_ms), end: ms(w.end_ms), text: cleanText(w.text) })
  return objects(data.lines).map((l) =>
    wordLine(
      { ...point(l), translation: cleanText(l.translation), roman: cleanText(l.romanization) },
      objects(l.words).map(point)
    )
  )
}

export function youtubeXml(raw: string) {
  const $ = load(raw, { xml: true })
  return $('timedtext body p')
    .toArray()
    .map((p) => {
      const node = $(p),
        start = ms(node.attr('t')),
        end = start + ms(node.attr('d'))
      const words = node
        .children('s')
        .toArray()
        .map((s) => ({ start: start + ms($(s).attr('t') ?? 0), end: NaN, text: $(s).text() }))
      return wordLine({ start, end, text: node.text() }, words)
    })
}

// 整组索引是原始行号，先匹配副轨再移除空白事件，避免空行之后整轨错位。
export function colorLyrics(value: unknown) {
  if (!value || typeof value !== 'object') return
  const data = value as ObjectRow
  const track = data.lyrics && typeof data.lyrics === 'object' ? (data.lyrics as ObjectRow) : data
  if (Array.isArray(track.lines) && typeof track.syncType === 'string') {
    const synced = ['SYLLABLE_SYNCED', 'LINE_SYNCED'].includes(track.syncType)
    const rows = objects(track.lines).map((l, i, list) => {
      const text = cleanText(l.words)
      const start = synced ? ms(l.startTimeMs) : NaN
      let end = synced ? ms(l.endTimeMs) : NaN
      const next = list[i + 1]
      if (next && !cleanText(next.words).trim() && !(end > start) && ms(next.startTimeMs) > start)
        end = ms(next.startTimeMs)
      const syllables = objects(l.syllables)
      if (!syllables.length) return { start, end, text }
      const count = syllables.reduce((n, s) => n + Number(s.numChars), 0)
      // 有的导出按 Unicode 码点计数，有的按 UTF-16 编码单元。先核对总长再切分。
      const chars = count === text.length ? undefined : Array.from(text)
      if (
        (chars && count !== chars.length) ||
        syllables.some((s) => !Number.isSafeInteger(Number(s.numChars)) || Number(s.numChars) <= 0)
      )
        return { start, end, text }
      let offset = 0
      const words = syllables.map((s) => {
        const left = offset
        offset += Number(s.numChars)
        const body = chars ? chars.slice(left, offset).join('') : text.slice(left, offset)
        return { start: ms(s.startTimeMs), end: ms(s.endTimeMs), text: body }
      })
      // 总长度正确也可能把一个扩展汉字拆成两半。保留原句和行时钟，避免生成非法的逐字片段。
      if (words.some(w => /\p{Surrogate}/u.test(w.text))) return { start, end, text }
      return wordLine({ start, end, text }, words)
    })
    if (!rows.length || (synced && !rows.some((r) => Number.isSafeInteger(r.start) && r.text.trim())))
      return
    const result = published(rows)
    const alternatives = objects(track.alternatives).slice(0, 64)
    if (!alternatives.length || rows.length !== track.lines.length) return result
    const voices = rows.map((r) =>
      Number.isSafeInteger(r.start)
        ? timedPart(r.start, r.end, r.text)
        : { text: r.text, time: -1, words: [] }
    )
    for (const { language, lines } of alternatives) {
      if (!Array.isArray(lines) || lines.length !== voices.length || typeof language !== 'string') continue
      for (const [i, text] of lines.entries()) {
        if (typeof text === 'string' && text.trim()) addLanguageText(voices[i], language, cleanText(text))
      }
    }
    return { ...result, voices: voices.filter((v) => v.text.trim()) }
  }
}

export function timedJson(value: unknown): Cue[] {
  if (!value || typeof value !== 'object') return []
  const data = value as ObjectRow
  let rich = value
  if (typeof data.richsync_body === 'string') {
    try {
      rich = JSON.parse(data.richsync_body)
    } catch {
      /* 尝试其他可用轨道。 */
    }
  }
  const lines = objects(rich)
  if (lines.some((v) => Array.isArray(v.l) && 'ts' in v))
    return lines.map((l) => {
      const start = seconds(l.ts),
        end = seconds(l.te)
      return wordLine(
        { start, end, text: cleanText(l.x) },
        objects(l.l).map((w) => ({ start: start + seconds(w.o), end: NaN, text: cleanText(w.c) }))
      )
    })
  if (lines.some((s) => 'text' in s && ('startMillis' in s || 'start_time' in s))) {
    // 两种导出的键相同，毫秒格式全用整数，即使相邻短句的数值跨度也很大。
    const spans = lines
      .map((s) => Number(s.end_time) - Number(s.start_time))
      .filter((v) => v > 0)
      .sort((a, b) => a - b)
    const scale =
      lines.every((s) => Number.isInteger(s.start_time) && Number.isInteger(s.end_time)) &&
      spans[Math.floor(spans.length / 2)] >= 250
        ? 1
        : 1000
    return lines.map((s) => ({
      start: s.startMillis != null ? ms(s.startMillis) : ms(s.start_time, scale),
      end: s.endMillis != null ? ms(s.endMillis) : ms(s.end_time, scale),
      text: cleanText(s.text)
    }))
  }
  const events = objects(data.events)
  if (events.some((e) => Array.isArray(e.segs)))
    return events.map((e) => {
      const start = ms(e.tStartMs),
        end = start + ms(e.dDurationMs)
      const words = objects(e.segs).map((s) => ({
        start: start + ms(s.tOffsetMs ?? 0),
        end: NaN,
        text: cleanText(s.utf8)
      }))
      return wordLine({ start, end, text: words.map((w) => w.text).join('') }, words)
    })
  const word = (w: ObjectRow) => ({
    start: seconds(w.start),
    end: seconds(w.end),
    text: cleanText(w.word ?? w.text)
  })
  const segments = objects(data.segments)
  if (segments.some((s) => Array.isArray(s.words)))
    return segments.map((s) => wordLine(word(s), objects(s.words).map(word)))
  if (segments.some((s) => 'body' in s && 'startTime' in s))
    return segments.map((s) => ({
      start: seconds(s.startTime),
      end: seconds(s.endTime),
      text: cleanText(s.body)
    }))
  if (Array.isArray(data.word_segments)) return objects(data.word_segments).map(word)
  if (Array.isArray(data.body))
    return objects(data.body).map((s) => ({
      start: seconds(s.from),
      end: seconds(s.to),
      text: cleanText(s.content)
    }))
  if ('start' in data && 'end' in data && typeof data.text === 'string') return [word(data)]
  return []
}

export function unwrapTrack(value: unknown) {
  if (typeof value !== 'string') return ''
  const compact = value.replace(/\s/g, '')
  if (compact.length >= 8 && compact.length % 4 === 0 && /^[a-z0-9+/]+=*$/i.test(compact)) {
    const bytes = Buffer.from(compact, 'base64')
    if (bytes.toString('base64') === compact) {
      const text = bytes.toString('utf8')
      if (
        !text.includes('\uFFFD') &&
        /^\s*(?:\[(?:[\d,:.]+|\w+:[^\]]+)\]|<(?:(?:\w+:)?tt|QrcInfos)\b)/i.test(text)
      )
        return text
    }
  }
  return value
}
