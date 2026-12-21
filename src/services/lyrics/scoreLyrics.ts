import { load } from 'cheerio'
import { unzipSync } from 'fflate'
import { stamp } from '../../core/neteaseLyrics'
import { timedPart, type Line } from '../../core/lyrics'
import type { LyricsData } from './lyricFormats'

// Read one score / graphic from memory. Never extract archive paths or
// load external resources referenced by the score.
export function packedSong(bytes: Buffer, graphic: boolean) {
  let remaining = graphic ? 12000000 : 4000000
  const files = unzipSync(bytes, {
    filter(entry) {
      if (
        !entry.originalSize ||
        entry.originalSize > remaining ||
        (entry.name.startsWith('META-INF/') && entry.name !== 'META-INF/container.xml') ||
        !(graphic ? /\.cdg$/i : /\.(musicxml|xml)$/i).test(entry.name)
      )
        return false
      remaining -= entry.originalSize
      return true
    }
  })
  const manifest = files['META-INF/container.xml']
  if (!graphic && manifest) {
    const $ = load(Buffer.from(manifest).toString('utf8'), { xml: true })
    const name = $('rootfile').first().attr('full-path')
    if (!name || /^[\\/]|(?:^|[\\/])\.\.(?:[\\/]|$)|:/.test(name) || !Object.hasOwn(files, name))
      throw Error('Missing score rootfile')
    return Buffer.from(files[name])
  }
  const payload = Object.values(files)
  if (payload.length !== 1) throw Error('Expected one score')
  return Buffer.from(payload[0])
}

export function singingGame(raw: string): LyricsData {
  const bpm = Number(raw.match(/^#BPM:\s*([\d.,]+)/im)?.[1].replace(',', '.'))
  const gap = Number(raw.match(/^#GAP:\s*(-?[\d.,]+)/im)?.[1].replace(',', '.') ?? 0)
  if (!bpm || !Number.isFinite(bpm) || !Number.isFinite(gap)) {
    // A malformed tempo removes the beat clock, not the note text.
    const rows = raw.split(/^(?:-|P|E).*$/m).map((part) =>
      [...part.matchAll(/^[:*FRG]\s+-?\d+\s+\d+\s+-?\d+\s(.*)$/gm)]
        .map((m) => m[1])
        .join('')
        .trim()
    )
    return { lyric: rows.filter(Boolean).join('\n') }
  }
  const relative = /^#RELATIVE:\s*yes\s*$/im.test(raw)
  const offsets = new Map<Line['side'], number>()
  let side: Line['side'],
    buffer = '',
    start = 0,
    end = 0,
    tempo = bpm,
    base = gap,
    beat = 0
  const at = (n: number) => Math.round(base + ((n - beat) * 15000) / tempo)
  const voices: Line[] = [],
    rows: string[] = []
  function flush() {
    if (!buffer) return
    voices.push({ ...timedPart(start, end, buffer), side })
    rows.push(stamp(start) + buffer)
    buffer = ''
  }
  for (const row of raw.split('\n')) {
    if (/^(?:-|P|E)/.test(row)) flush()
    if (row.startsWith('P')) side = /^P\s*2/.test(row) ? 'end' : 'start'
    const offset = offsets.get(side) ?? 0
    if (relative && row.startsWith('-')) {
      const advance = row.match(/^-\s+-?\d+\s+(\d+)\s*$/)
      if (!advance) throw Error('Missing relative beat offset')
      offsets.set(side, offset + Number(advance[1]))
    }
    const change = row.match(/^B\s+(-?\d+)\s+([\d.,]+)/)
    if (change && Number(change[2].replace(',', '.')) > 0) {
      base = at(Number(change[1]))
      beat = Number(change[1])
      tempo = Number(change[2].replace(',', '.'))
    }
    const note = row.match(/^[:*FRG]\s+(-?\d+)\s+(\d+)\s+-?\d+\s(.*)$/)
    if (!note) continue
    const time = at(offset + Number(note[1]))
    end = at(offset + Number(note[1]) + Number(note[2]))
    if (!buffer) start = Math.max(0, time)
    buffer += '<' + Math.max(0, time - start) + ',' + Math.max(0, end - time) + '>' + note[3]
  }
  flush()
  return { lyric: rows.join('\n'), voices: voices.sort((a, b) => a.time - b.time) }
}

export function scoreText(raw: string, ext: string): LyricsData {
  if (ext === 'abc')
    return {
      lyric: [...raw.matchAll(/^[wW]:\s*(.+)$/gm)]
        .map((m) => m[1].replace(/[-_*|]/g, '').replaceAll('~', ' '))
        .join('\n')
    }
  if (ext === 'ly')
    return {
      lyric: [...raw.matchAll(/\\(?:lyricmode|addlyrics|lyrics)\s*\{([^{}]*)\}/g)]
        .map((m) =>
          m[1]
            .replace(/%[^\n]*|\\\w+|_+|"/g, '')
            .replace(/\s*--\s*/g, '')
            .trim()
        )
        .join('\n')
    }
  if (ext === 'mei') {
    const $ = load(raw, { xml: true })
    return {
      lyric: $('measure')
        .toArray()
        .map((el) =>
          $(el)
            .find('syl')
            .toArray()
            .map(
              (s) => $(s).text() + ($(s).attr('wordpos') === 'i' || $(s).attr('wordpos') === 'm' ? '' : ' ')
            )
            .join('')
            .trim()
        )
        .filter(Boolean)
        .join('\n')
    }
  }
  return {
    lyric: raw
      .split('\n')
      .filter((l) => !/^\s*(?:#|\{)/.test(l))
      .map((l) => l.replace(/\[[^\]]*\]/g, ''))
      .join('\n')
      .trim()
  }
}

export function happyLyrics(raw: string): LyricsData {
  const rows: { start: number; end: number; line: string }[] = []
  const segmenter = new Intl.Segmenter()
  let expanded = 0
  for (const m of raw.matchAll(
    /haplayer\.lrc\(\s*['"]((?:<\d+,\d+>)+)['"]\s*,\s*['"](.+?)['"]\s*,\s*['"]((?:<[\d,]+>)+)['"]/gi
  )) {
    const clocks = [...m[1].matchAll(/<(\d+),(\d+)>/g)]
    const durations = [...m[3].matchAll(/<([\d,]+)>/g)]
    if ((expanded += m[2].length * clocks.length) > 4000000 || rows.length + clocks.length > 50000)
      throw Error('Oversized karaoke document')
    const pieces = m[2]
      .split(/(\[[^\]]+\]|<[^<>]+>)/)
      .flatMap((word, i) =>
        i % 2 ? [word.slice(1, -1)] : Array.from(segmenter.segment(word), (s) => s.segment)
      )
    for (const [i, clock] of clocks.entries()) {
      const lengths = durations[i]?.[1].split(',').map(Number)
      let offset = 0
      const line = pieces
        .map((w, j) => {
          if (pieces.length !== lengths?.length) return w
          const at = offset
          offset += lengths[j]
          return '<' + at + ',' + lengths[j] + '>' + w
        })
        .join('')
      if (line) rows.push({ start: +clock[1], end: +clock[2], line })
    }
  }
  rows.sort((a, b) => a.start - b.start)
  const data: LyricsData = {
    lyric: rows.map((r) => stamp(r.start) + r.line + '\n' + stamp(r.end)).join('\n')
  }
  const extra = raw.match(/haplayer\.extra\.lrc\(\s*['"]?([\w+/=]+)/i)?.[1]
  if (extra)
    try {
      const tracks = JSON.parse(Buffer.from(extra, 'base64').toString())
      if (Array.isArray(tracks?.content))
        for (const t of tracks.content) {
          if (!Array.isArray(t?.lyricContent)) continue
          const key = t.type === 1 ? 'translation' : 'roman'
          data[key] = t.lyricContent
            .slice(0, rows.length)
            .map(
              (v: unknown, i: number) =>
                stamp(rows[i].start) +
                (Array.isArray(v)
                  ? v.filter((w) => typeof w === 'string').join(key === 'roman' ? ' ' : '')
                  : '')
            )
            .join('\n')
        }
    } catch {
      /* Keep the voice even if the optional translation is corrupt. */
    }
  return data
}

export function singStar(raw: string): LyricsData {
  const $ = load(raw, { xml: true }),
    root = $('MELODY')
  const tempo = Number(root.attr('Tempo')?.replace(',', '.'))
  const resolution = root.attr('Resolution')
  const unit = 60000 / tempo / (resolution === 'Demisemiquaver' ? 8 : 4)
  const lines: string[] = []
  let cursor = 0
  for (const sentence of root.find('SENTENCE').toArray()) {
    const start = Math.round(cursor)
    let text = ''
    for (const el of $(sentence).children('NOTE').toArray()) {
      const note = $(el),
        word = note.attr('Lyric'),
        at = Math.round(cursor)
      const duration = Number(note.attr('Duration'))
      if (!(duration >= 0) || !(unit > 0) || !Number.isFinite(unit)) throw Error('Invalid SingStar clock')
      cursor += duration * unit
      if (word && word !== '-')
        text += '<' + (at - start) + ',' + (Math.round(cursor) - at) + '>' + word.replace(/-$/, '')
    }
    if (text) lines.push(stamp(start) + text, stamp(cursor))
  }
  return { lyric: lines.join('\n') }
}

export function musicXml(raw: string): LyricsData {
  const $ = load(raw, { xml: true })
  const scores = new Map<string, ReturnType<typeof $>[]>()
  for (const part of $('score-partwise > part, score-timewise > measure > part').toArray()) {
    const id = $(part).attr('id') ?? ''
    const sections = scores.get(id) ?? []
    if ($(part).parent().is('measure')) sections.push($(part))
    else for (const measure of $(part).children('measure').toArray()) sections.push($(measure))
    scores.set(id, sections)
  }
  const lines: string[] = []
  for (const measures of scores.values()) {
    let time = 0,
      divisions = 1,
      bpm = 120
    for (const measure of measures) {
      const verses = new Map<string, { origin: number; words: string }>()
      let furthest = time,
        previous = time
      for (const item of measure.children().toArray()) {
        const node = $(item)
        const value = Number(node.find('divisions').first().text())
        if (value > 0) divisions = value
        const tempo = Number(
          node.attr('tempo') || node.find('sound').attr('tempo') || node.find('per-minute').text()
        )
        if (tempo > 0) bpm = tempo
        const duration = (Number(node.children('duration').text()) * 60000) / bpm / divisions
        if (!Number.isFinite(duration) || duration < 0) continue
        if (item.name === 'backup') time = Math.max(0, time - duration)
        if (item.name === 'forward') time += duration
        if (item.name === 'note') {
          const chord = node.children('chord').length > 0
          if (!chord) previous = time
          for (const [i, entry] of node.children('lyric').toArray().entries()) {
            const lyric = $(entry)
            const key =
              (node.children('voice').text() || '1') +
              ':' +
              (lyric.attr('number') || lyric.attr('name') || String(i))
            const text = lyric.children('text').text()
            if (text) {
              const at = Math.round(previous)
              const verse = verses.get(key) ?? { origin: at, words: '' }
              verses.set(key, verse)
              const boundary = /^(end|single)$/.test(lyric.children('syllabic').text())
              verse.words +=
                '<' + (at - verse.origin) + ',' + Math.round(duration) + '>' + text + (boundary ? ' ' : '')
            }
          }
          if (!chord) time += duration
        }
        furthest = Math.max(furthest, time)
      }
      time = furthest
      for (const { origin, words } of verses.values()) lines.push(stamp(origin) + words.trimEnd())
    }
  }
  return { lyric: lines.join('\n') }
}
