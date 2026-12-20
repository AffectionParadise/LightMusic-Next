import { load } from 'cheerio'
import { JSON_SCHEMA, load as yaml } from 'js-yaml'

export type Cue = { start: number; end: number; text: string; translation?: string; roman?: string }
type ObjectRow = Record<string, unknown>
export function objects(value: unknown): ObjectRow[] {
  return Array.isArray(value)
    ? value.slice(0, 50000).filter((v) => v && typeof v === 'object' && !Array.isArray(v))
    : []
}
export const cleanText = (v: unknown) => (typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ') : '')
export function yamlData(raw: string) {
  // A lyric document never needs aliases, application types or merge keys.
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

function wordLine(row: Cue, words: Cue[]) {
  if (!words.length || !Number.isSafeInteger(row.start)) return row
  if (words.some((w, i) => !(w.start >= row.start) || (i > 0 && w.start < words[i - 1].start))) return row
  // Keep punctuation and spaces from the transcript if the recognizer
  // omitted them from the word array.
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

export function songbook(raw: string) {
  const $ = load(raw, { xml: true }),
    song = $.root().children('song'),
    lyrics = song.children('lyrics')
  if (!lyrics.length) return
  const order = (song.find('verseOrder').first().text() || song.children('presentation').text())
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const verses = new Map<string, Map<string, string>>()
  const put = (key: string, lang: string, text: string) => {
    if (!text.trim()) return
    const v = verses.get(key) ?? new Map<string, string>()
    v.set(lang, [v.get(lang), text.trim()].filter(Boolean).join('\n'))
    verses.set(key, v)
  }
  for (const [i, el] of lyrics.children('verse').toArray().entries()) {
    const verse = $(el)
    const name = verse.attr('name')?.toLowerCase() ?? String(i)
    const lang = verse.attr('lang') || verse.attr('xml:lang') || ''
    for (const line of verse.children('lines').toArray()) {
      const group = $(line)
      group.find('chord,comment').remove()
      group.find('br').replaceWith('\n')
      put(name, lang, group.text())
    }
  }
  if (!lyrics.children().length) {
    let section = ''
    const lines: string[] = []
    for (const line of lyrics.text().split(/\r?\n/)) {
      const label = line.match(/^\s*\[([^\]]+)\]\s*$/)
      if (label) {
        put(section, '', lines.join('\n'))
        lines.length = 0
        section = label[1].toLowerCase()
      } else if (!/^\s*[.;]/.test(line) && line.trim()) lines.push(line.trim())
    }
    put(section, '', lines.join('\n'))
  }
  const keys = order.length && order.every((name) => verses.has(name)) ? order : Array.from(verses.keys())
  const original: string[] = [],
    translation: string[] = []
  let size = 0
  for (const name of keys) {
    const group = verses.get(name)!
    const [lead, second] = group.values()
    const sub = group.get('zh') || group.get('zh-Hans') || second
    if ((size += lead.length + (sub?.length ?? 0)) > 4000000 || original.length >= 50000)
      throw Error('Oversized verse list')
    original.push(lead)
    translation.push(sub === lead ? '' : (sub ?? ''))
  }
  if (original.length)
    return {
      lyric: original.join('\n'),
      translation: translation.some(Boolean) ? translation.join('\n') : undefined
    }
}

export function timedJson(value: unknown): Cue[] {
  if (!value || typeof value !== 'object') return []
  const data = value as ObjectRow
  const track = data.lyrics && typeof data.lyrics === 'object' ? (data.lyrics as ObjectRow) : data
  if (Array.isArray(track.lines) && typeof track.syncType === 'string') {
    const synced = ['SYLLABLE_SYNCED', 'LINE_SYNCED'].includes(track.syncType)
    return objects(track.lines).map((l) => {
      const text = cleanText(l.words)
      const start = synced ? ms(l.startTimeMs) : NaN
      const end = synced ? ms(l.endTimeMs) : NaN
      let offset = 0
      const words = objects(l.syllables).map((s) => {
        const left = offset
        offset += Number(s.numChars)
        return { start: ms(s.startTimeMs), end: ms(s.endTimeMs), text: text.slice(left, offset) }
      })
      return wordLine({ start, end, text }, words)
    })
  }
  let rich = value
  if (typeof data.richsync_body === 'string') {
    try {
      rich = JSON.parse(data.richsync_body)
    } catch {
      /* Try the other available tracks. */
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
    // Two exports use the same keys. Millisecond writers emit integers
    // throughout and long numeric spans even for short, adjacent cues.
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
