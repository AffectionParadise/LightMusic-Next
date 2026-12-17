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
        entry.name.startsWith('META-INF/') ||
        !(graphic ? /\.cdg$/i : /\.(musicxml|xml)$/i).test(entry.name)
      )
        return false
      remaining -= entry.originalSize
      return true
    }
  })
  const payload = Object.values(files)
  if (payload.length !== 1) throw Error('Expected one score')
  return Buffer.from(payload[0])
}

export function singingGame(raw: string): LyricsData {
  const bpm = Number(raw.match(/^#BPM:\s*([\d.,]+)/im)?.[1].replace(',', '.'))
  const gap = Number(raw.match(/^#GAP:\s*(-?[\d.,]+)/im)?.[1].replace(',', '.') ?? 0)
  if (!bpm || !Number.isFinite(bpm)) throw Error('Missing tempo')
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
    const change = row.match(/^B\s+(-?\d+)\s+([\d.,]+)/)
    if (change && Number(change[2].replace(',', '.')) > 0) {
      base = at(Number(change[1]))
      beat = Number(change[1])
      tempo = Number(change[2].replace(',', '.'))
    }
    const note = row.match(/^[:*FRG]\s+(-?\d+)\s+(\d+)\s+-?\d+\s(.*)$/)
    if (!note) continue
    const time = at(Number(note[1]))
    end = at(Number(note[1]) + Number(note[2]))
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

export function musicXml(raw: string): LyricsData {
  const $ = load(raw, { xml: true })
  const part = $('part')
    .filter((_, p) => $(p).find('lyric text').length > 0)
    .first()
  let time = 0,
    divisions = 1,
    bpm = 120
  const lines: string[] = []
  for (const measure of part.children('measure').toArray()) {
    let furthest = time,
      origin = -1,
      previous = time,
      words = ''
    for (const item of $(measure).children().toArray()) {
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
        const lyric = node.children('lyric').first()
        const text = lyric.children('text').text()
        if (text) {
          const at = Math.round(previous)
          if (origin < 0) origin = at
          const boundary = /^(end|single)$/.test(lyric.children('syllabic').text())
          words += '<' + (at - origin) + ',' + Math.round(duration) + '>' + text + (boundary ? ' ' : '')
        }
        if (!chord) time += duration
      }
      furthest = Math.max(furthest, time)
    }
    time = furthest
    if (words) lines.push(stamp(origin) + words.trimEnd())
  }
  return { lyric: lines.join('\n') }
}
