import { vsq } from './binaryVocals'
import { gameVocals, ncn, type Ncn, type GameTrack } from './karaokeTracks'
import { tickClock } from './vocalProjects'
import { projectJson } from '../projectJson'
import { productionText } from './productionText'
import { load } from 'cheerio'
import { stamp } from '../../core/neteaseLyrics'
import type { LyricsData } from './lyricFormats'
export type Caption = import('../../shared/playbackTools').SubtitleRow
export function asLyrics(rows: Caption[]): LyricsData {
  const lyric = rows
    .filter((r) => r.text?.trim())
    .map(
      (r) =>
        (r.start >= 0 && Number.isFinite(r.start) ? stamp(Math.round(r.start * 1000)) : '') +
        r.text.replace(/\s*\n\s*/g, ' ') +
        (r.start >= 0 && r.end > r.start && Number.isFinite(r.end)
          ? '\n' + stamp(Math.round(r.end * 1000))
          : '')
    )
    .join('\n')
  if (!lyric) throw Error('No text')
  return { lyric }
}
const seconds = (s: string) =>
  s
    .trim()
    .replace(',', '.')
    .split(':')
    .reduce((t, x) => t * 60 + Number(x), 0)
function clean(text: string) {
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^<>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()
}

// MIDI lyric/text events are in ticks. Sort tracks before applying the tempo map.
export function midiLyrics(buf: Buffer, companion?: Ncn | string): LyricsData {
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'RMID') {
    const limit = Math.min(buf.length, 8 + buf.readUInt32LE(4))
    for (let i = 12; i + 8 <= limit;) {
      const length = buf.readUInt32LE(i + 4)
      if (i + 8 + length > limit) throw Error('Truncated RMID')
      if (buf.toString('ascii', i, i + 4) === 'data') {
        buf = buf.subarray(i + 8, i + 8 + length)
        break
      }
      i += 8 + length + (length % 2)
    }
  }
  if (buf.toString('ascii', 0, 4) !== 'MThd' || buf.length < 14 || buf.readUInt16BE(8) > 2)
    throw Error('Unsupported MIDI')
  const ppq = buf.readUInt16BE(12)
  const smpte = ppq & 0x8000 ? -buf.readInt8(12) : 0
  if (!ppq || (smpte && (![24, 25, 29, 30].includes(smpte) || !buf[13])))
    throw Error('Unsupported time division')
  type Event = { tick: number; tempo?: number; type?: number; text?: string }
  const sequences: Event[][] = [[]]
  const vocalTracks: string[] = []
  const games: GameTrack[] = []
  let noteCount = 0
  let beats = 4
  let events = sequences[0]
  let pos = 8 + buf.readUInt32BE(4)
  for (let tr = 0; tr < buf.readUInt16BE(10); tr++) {
    const chunks: Buffer[] = []
    const game: GameTrack = { name: '', notes: [], lyrics: [] }
    const textEvents: GameTrack['lyrics'] = []
    const held = new Map<number, number>()
    if (tr && buf.readUInt16BE(8) === 2) {
      events = []
      sequences.push(events)
    }
    if (buf.toString('ascii', pos, pos + 4) !== 'MTrk') throw Error('MTrk')
    const end = pos + 8 + buf.readUInt32BE(pos + 4)
    if (end > buf.length) throw Error('Truncated MIDI')
    pos += 8
    let tick = 0,
      status = 0
    function vlq() {
      let n = 0
      for (let i = 0; i < 4 && pos < end; i++) {
        const v = buf[pos++]
        n = n * 128 + (v & 127)
        if (v < 128) return n
      }
      throw Error('Bad MIDI length')
    }
    while (pos < end) {
      tick += vlq()
      if (buf[pos] >= 128) status = buf[pos++]
      if (status === 255 || status === 240 || status === 247) {
        const type = status === 255 ? buf[pos++] : 0,
          length = vlq()
        if (pos + length > end || events.length > 100000) throw Error('Invalid MIDI')
        if (type === 81 && length === 3) events.push({ tick, tempo: buf.readUIntBE(pos, 3) })
        if (type === 3) game.name = buf.toString('utf8', pos, pos + length).trim()
        if (type === 88 && !tick && length >= 2) beats = (buf[pos] * 4) / Math.pow(2, buf[pos + 1])
        if (type === 1 && /^DM:\d+:/.test(buf.toString('ascii', pos, pos + Math.min(length, 16)))) {
          const data = buf.subarray(pos, pos + length)
          chunks.push(data.subarray(data.indexOf(58, 3) + 1))
        } else if ((type === 5 || type === 1) && length) {
          const b = buf.subarray(pos, pos + length)
          let text = b.toString()
          if (text.includes('\ufffd')) text = new TextDecoder('gb18030').decode(b)
          if (!text.startsWith('@')) events.push({ tick, type, text })
          if (type === 5) game.lyrics.push({ tick, text })
          else if (/^(?:PART VOCALS|HARM[123])$/.test(game.name) && !text.startsWith('@'))
            textEvents.push({ tick, text })
        }
        pos += length
        status = 0
      } else if (status >= 128 && status < 240) {
        if ((status & 224) === 128 && /^(?:PART |HARM)/.test(game.name)) {
          const pitch = buf[pos],
            key = (status & 15) * 128 + pitch
          if (status & 16 && buf[pos + 1]) {
            if (++noteCount > 100000) throw Error('Too many game notes')
            held.set(key, game.notes.push({ start: tick, end: tick, pitch }) - 1)
          } else {
            const i = held.get(key)
            if (i !== undefined) game.notes[i].end = tick
            held.delete(key)
          }
        }
        pos += (status & 224) === 192 ? 1 : 2
      } else throw Error('MIDI status')
    }
    if (pos !== end) throw Error('Truncated event')
    if (!game.lyrics.length) game.lyrics = textEvents
    if (game.notes.length) games.push(game)
    if (chunks.length) {
      const data = Buffer.concat(chunks)
      vocalTracks.push(
        data.toString().includes('\uFFFD') ? new TextDecoder('shift_jis').decode(data) : data.toString()
      )
    }
  }
  if (vocalTracks.length && !smpte) {
    const data = vsq(
      vocalTracks,
      sequences
        .flat()
        .filter((e) => e.tempo)
        .map((e) => ({ at: e.tick, bpm: 60000000 / e.tempo! })),
      ppq,
      beats
    )
    if (data.lyric) return data
  }
  if (!smpte && sequences.length === 1 && (companion || games.length)) {
    const time = tickClock(
      ppq,
      sequences[0].filter((e) => e.tempo).map((e) => ({ at: e.tick, bpm: 60000000 / e.tempo! }))
    )
    if (typeof companion === 'object') return ncn(companion, time, ppq)
    const result = gameVocals(games, time, companion)
    if (result) return result
  }
  const out: Caption[] = []
  for (const events of sequences) {
    const kind = events.some((e) => e.type === 5) ? 5 : 1
    const notes: { start: number; text: string }[] = []
    let tempo = 500000,
      prev = 0,
      time = 0
    for (const e of events.sort((a, b) => a.tick - b.tick)) {
      time +=
        (e.tick - prev) * (smpte ? 1 / ((smpte === 29 ? 29.97 : smpte) * buf[13]) : tempo / (ppq * 1e6))
      prev = e.tick
      if (e.tempo) tempo = e.tempo
      if (e.type === kind && e.text) notes.push({ start: time, text: e.text })
    }
    for (const [i, n] of notes.entries()) {
      const next = notes[i + 1]?.start ?? n.start + 2
      const text = n.text.replace(/^[/\\\r\n]+/, '')
      const prior = out.at(-1)
      if (!i || !prior || text !== n.text || n.start - prior.start > 8)
        out.push({ start: n.start, end: next, text: '' })
      const line = out.at(-1)!
      line.end = next
      if (text)
        line.text +=
          '<' +
          Math.round((n.start - line.start) * 1000) +
          ',' +
          Math.round((next - n.start) * 1000) +
          '>' +
          text
    }
  }
  return asLyrics(out)
}

export function extraText(
  raw: string,
  ext: string,
  fps = 25,
  pjsFrames = false,
  reading = false
): Caption[] {
  const production = productionText(raw, ext, fps, reading)
  if (production.length || ext === 'csv' || ext === 'tsv') return production
  const rows: Caption[] = []
  const put = (a: number, b: number, text: unknown) => {
    if (typeof text !== 'string' || !text.trim() || rows.length >= 50000) return
    if (!Number.isFinite(a) || a < 0 || a > 604800) {
      if (reading) rows.push({ start: -1, end: -1, text: text.trim() })
      return
    }
    rows.push({ start: a, end: Number.isFinite(b) && b > a ? b : a + 3, text: text.trim() })
  }
  if (['json3', 'json', 'jsonl', 'atpj', 'clqtt'].includes(ext)) {
    const data =
      ext === 'jsonl'
        ? raw
            .split('\n')
            .filter(Boolean)
            .map((l) => JSON.parse(l))
        : JSON.parse(raw)
    const project = projectJson(data, fps)
    if (project.length) return project
    const parts = Array.isArray(data)
      ? data
      : (data?.segments ?? data?.events ?? data?.words ?? data?.transcription ?? data?.cues)
    if (Array.isArray(parts))
      for (const v of parts) {
        if (!v || typeof v !== 'object') continue
        if (Array.isArray(v.timestamp)) put(Number(v.timestamp[0]), Number(v.timestamp[1]), v.text)
        else if (v.displayTimeOffset != null) put(Number(v.displayTimeOffset), NaN, v.text)
        else if (Array.isArray(v.segs))
          put(
            v.tStartMs == null ? NaN : v.tStartMs / 1000,
            (+v.tStartMs + +v.dDurationMs) / 1000,
            v.segs.map((x: { utf8?: string }) => x?.utf8 || '').join('')
          )
        else if (v.offsets)
          put(v.offsets.from == null ? NaN : v.offsets.from / 1000, v.offsets.to / 1000, v.text)
        else
          put(
            Number(
              String(v.start ?? v.startTime ?? v.time ?? (v.startMs ?? v.timeMs ?? NaN) / 1000).trim() ||
                NaN
            ),
            Number(v.end ?? v.endTime ?? v.endMs / 1000),
            v.text ?? v.word
          )
      }
    return rows
  }
  if (
    [
      'xml',
      'srv1',
      'srv2',
      'srv3',
      'ytt',
      'eaf',
      'smil',
      'ttxt',
      'trs',
      'usf',
      'tt',
      'itt',
      'dfxp',
      'ttml',
      'isma',
      'ismt'
    ].includes(ext)
  ) {
    if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw Error('Unsupported entity')
    const $ = load(raw, { xml: true })
    if (reading && ext === 'xml') {
      // Read only the lyrics element of a songbook. Ignore titles, chords and stage notes.
      const lyrics = $.root().children('song').children('lyrics')
      if (lyrics.length) {
        const lines = lyrics.find('verse > lines')
        if (lines.length) {
          lines.each((_, el) => {
            const section = $(el)
            section.find('chord,comment').remove()
            section.find('br').replaceWith('\n')
            for (const line of section.text().split(/\r?\n/)) put(NaN, NaN, line)
          })
        } else if (!lyrics.children().length) {
          for (const line of lyrics.text().split(/\r?\n/)) {
            if (!/^\s*(?:[.;]|\[[^\]]+\]\s*$)/.test(line)) put(NaN, NaN, line)
          }
        }
        return rows
      }
    }
    $('transcript text,timedtext p').each((_, el) => {
      const t = $(el),
        ms = t.attr('t') != null
      const value = t.attr(ms ? 't' : 'start')?.trim()
      const a = value ? Number(value) / (ms ? 1000 : 1) : NaN
      put(a, a + (ms ? Number(t.attr('d')) / 1000 : Number(t.attr('dur'))), t.text())
    })
    const slots = new Map<string, number>()
    $('TIME_SLOT').each((_, el) => {
      const value = $(el).attr('TIME_VALUE')?.trim()
      if (value) slots.set($(el).attr('TIME_SLOT_ID') || '', Number(value) / 1000)
    })
    $('ALIGNABLE_ANNOTATION').each((_, el) => {
      const t = $(el),
        at = (n: number) => slots.get(t.attr('TIME_SLOT_REF' + n) || '') ?? NaN
      put(at(1), at(2), t.find('ANNOTATION_VALUE').text())
    })
    const selectors = reading
      ? 'subtitle, textstream[begin], text[begin], TextSample'
      : 'subtitle[start][stop], textstream[begin], text[begin], TextSample[sampleTime]'
    $(selectors).each((_, el) => {
      const t = $(el)
      const start = (t.attr('start') || t.attr('sampleTime') || t.attr('begin') || '')
        .trim()
        .replace(/s$/, '')
      if (t.parents('SubtitleEditorProject').length) {
        const track = t.closest('subtitles')
        const scale = track.attr('timing_mode') === 'FRAME' ? Number(track.attr('framerate')) || fps : 1000
        put(Number(start) / scale, Number(t.attr('end')) / scale, t.attr('text'))
        return
      }
      const a = start ? seconds(start) : NaN
      put(a, seconds(t.attr('stop') || t.attr('end') || ''), t.attr('text') || t.text())
    })
    return rows
  }
  if (ext === 'textgrid') {
    for (const m of raw.matchAll(
      /intervals\s*\[\d+\]\s*:\s*xmin\s*=\s*([\d.]+)\s*xmax\s*=\s*([\d.]+)\s*text\s*=\s*"((?:[^"]|"")*)"/g
    ))
      put(+m[1], +m[2], m[3].replace(/""/g, '"'))
    return rows
  }
  // PJS and bracketed timecodes default to tenths. The explicit frame switch
  // uses the import FPS, independent of any embedded MicroDVD frame header.
  const units = pjsFrames === true ? (Number.isFinite(fps) && fps >= 1 && fps <= 240 ? fps : 25) : 10
  const bpm = Number(raw.match(/^#BPM:([\d.,]+)/im)?.[1].replace(',', '.'))
  let beat = 15 / bpm,
    base = Number(raw.match(/^#GAP:([-\d.,]+)/im)?.[1].replace(',', '.')) / 1000 || 0
  let phrase: Caption | undefined
  const mpRate = Number(raw.match(/^FORMAT=(\d+(?:\.\d+)?)\s*$/im)?.[1]) || 1
  let relative = 0
  // Iterate non-empty lines lazily, including for large standalone subtitles.
  for (const [line] of raw.matchAll(/[^\n]+/g)) {
    if (line.length > 32768) continue
    const m = line.trim().match(/^\{(\d+)\}\{(\d+)\}(.*)$/)
    if (m) {
      if (m[1] === m[2] && +m[1] <= 1 && +m[3] >= 1 && +m[3] <= 240) fps = +m[3]
      else put(+m[1] / fps, +m[2] / fps, m[3].replace(/\{[^}]*\}/g, '').replace(/\|/g, '\n'))
      continue
    }
    const mpl = line.match(/^\s*\[(\d+)\]\[(\d+)\]\s*(.+)/)
    if (mpl) {
      const start = +mpl[1] / units
      const end = +mpl[2] / units
      if (pjsFrames && (end <= start || end > 604800)) continue
      put(start, end, mpl[3].replace(/(^|\|)\//g, '$1').replace(/\|/g, '\n'))
      continue
    }
    if (ext === 'pjs') {
      const f = line.match(/^\s*(\d+)\s*,\s*(\d+)\s*,\s*"(.*)"\s*$/)
      if (f) put(+f[1] / units, +f[2] / units, f[3])
      continue
    }
    if (bpm > 0) {
      const fields = line.match(/^([:*FRGB])\s+(-?\d+)\s+(\d+)(?:\s+-?\d+\s(.*))?$/)
      if (/^(?:-|E|P\d)/.test(line)) phrase = undefined
      if (!fields) continue
      const [, type, pos, len] = fields
      if (type === 'B' && +len > 0) {
        const next = 15 / +len
        base += +pos * (beat - next)
        beat = next
        continue
      }
      const a = base + beat * +pos,
        b = a + beat * +len
      if (!phrase) {
        phrase = { start: Math.max(0, a), end: b, text: '' }
        rows.push(phrase)
      }
      phrase.text +=
        '<' +
        Math.round((a - phrase.start) * 1000) +
        ',' +
        Math.round((b - a) * 1000) +
        '>' +
        (fields[4] || '')
      phrase.end = b
      continue
    }
    const cols = line.trim().split(/\s+/)
    if (ext === 'ctm') {
      put(
        +cols[2],
        +cols[2] + +cols[3],
        cols
          .slice(4, cols.length > 5 && /^(?:0|1)(?:\.\d+)?$/.test(cols.at(-1)!) ? -1 : undefined)
          .join(' ')
      )
      continue
    }
    if (ext === 'stm') {
      put(+cols[3], +cols[4], cols.slice(6).join(' '))
      continue
    }
    if (ext === 'rttm' && cols[0] === 'SPEAKER') {
      put(+cols[3], +cols[3] + +cols[4], cols[7])
      continue
    }
    if (ext === 'mpsub') {
      if (/^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?$/.test(line)) {
        relative += +cols[0] / mpRate
        phrase = { start: relative, end: relative + +cols[1] / mpRate, text: '' }
        relative = phrase.end
        rows.push(phrase)
      } else if (phrase && line.trim()) phrase.text += line + '\n'
      continue
    }
    const csv = line.match(/^"?([\d.:]+)"?[\t,;]"?([\d.:]+)"?[\t,;]"?(.+?)"?$/)
    if (csv) {
      const unit = ext === 'tsv' && /^start\tend\ttext/i.test(raw) ? 1000 : 1
      put(seconds(csv[1]) / unit, seconds(csv[2]) / unit, csv[3])
      continue
    }
    const v = line.match(/^(\d+:\d+:\d+)(?:[= ]|:(?!\d\d(?:\s|$)))(.+)/)
    if (v) put(seconds(v[1]), 0, clean(v[2]).replace(/\|/g, '\n'))
  }
  return rows.filter((x) => x.text.trim()).map((x) => ({ ...x, text: x.text.trim() }))
}
