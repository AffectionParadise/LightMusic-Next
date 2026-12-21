import { load } from 'cheerio'
import { unzipSync } from 'fflate'
import { stamp } from '../../core/neteaseLyrics'
import { timedPart, type Line } from '../../core/lyrics'
import { cleanText, objects, yamlData } from './structuredLyrics'
import { decodeSongText } from './lyricEncoding'
import type { LyricsData } from './lyricFormats'

type Row = Record<string, unknown>
const object = (v: unknown): Row => (v && typeof v === 'object' ? (v as Row) : {})
export type VocalNote = { at: number; length: number; text: string; reading?: string }
type Note = VocalNote
type Tempo = { at: number; bpm: number }

// Convert ticks through a piecewise tempo map. Both ends of a sustained
// syllable must cross tempo changes, even in overlapping vocal parts.
export function tickClock(ppq: number, tempos: Tempo[], lead = 0) {
  if (!(ppq > 0 && Number.isFinite(ppq)) || !Number.isFinite(lead)) throw Error('Invalid project clock')
  let at = 0,
    ms = 0,
    slope = 500 / ppq
  const map = [{ at, ms, slope }]
  for (const change of tempos.sort((a, b) => a.at - b.at)) {
    if (!(change.at >= at && change.bpm > 0 && Number.isFinite(change.bpm))) continue
    ms += (change.at - at) * slope
    at = change.at
    slope = 60000 / ppq / change.bpm
    map.push({ at, ms, slope })
  }
  function time(tick: number) {
    let a = 0,
      b = map.length
    while (a + 1 < b) {
      const m = (a + b) >> 1
      if (map[m].at <= tick) a = m
      else b = m
    }
    const section = map[a]
    return section.ms + (tick - section.at) * section.slope
  }
  const zero = time(lead)
  return (tick: number) => Math.round(time(tick) - zero)
}

export function performance(ppq: number, tempos: Tempo[], tracks: Note[][], lead = 0): LyricsData {
  const time = tickClock(ppq, tempos, lead)
  const lines: string[] = []
  const voiced = tracks.some((track) => track.some((n) => n.reading))
  const voices: Line[] = []
  let count = 0
  for (const track of tracks) {
    let origin = 0,
      stop = 0,
      text = '',
      roman = ''
    function flush() {
      if (text) {
        lines.push(stamp(origin) + text, stamp(stop))
        if (voiced) voices.push({ ...timedPart(origin, stop, text), roman: roman || undefined })
      }
      text = ''
      roman = ''
    }
    for (const note of track.sort((a, b) => a.at - b.at)) {
      if (++count > 100000) throw Error('Too many notes')
      const start = time(note.at),
        end = time(note.at + note.length)
      if (!note.text || !(start >= 0 && end > start && end <= 604800000)) continue
      if (text && (start - stop > 700 || start < stop - 20 || start - origin > 12000)) flush()
      if (!text) origin = start
      text += '<' + (start - origin) + ',' + (end - start) + '>' + note.text
      if (note.reading) roman += (roman ? ' ' : '') + note.reading
      stop = end
    }
    flush()
  }
  return { lyric: lines.join('\n'), ...(voiced && { voices }) }
}

function archive(data: Buffer, ext: string) {
  let found = false
  const files = unzipSync(data, {
    filter: (e) => {
      const name = e.name.replaceAll('\\', '/')
      if (
        ext === 'vpr'
          ? name !== 'Project/sequence.json'
          : ext === 'ppsf'
            ? name !== 'ppsf.json'
            : !/^[^/]+\.mscx$/i.test(name)
      )
        return false
      if (found || e.originalSize > 4000000 || !e.originalSize) throw Error('Invalid project archive')
      found = true
      return true
    }
  })
  if (!found) throw Error('Missing project')
  return decodeSongText(Buffer.from(Object.values(files)[0]))
}

function ust(raw: string) {
  const notes: Note[] = [],
    tempos: Tempo[] = []
  let at = 0
  for (const section of raw.split(/^\[#(?:SETTING|\d+)\]\s*$/gm)) {
    const bpm = Number(section.match(/^Tempo=([\d.]+)/m)?.[1])
    if (bpm > 0) tempos.push({ at, bpm })
    const length = Number(section.match(/^Length=(\d+)/m)?.[1])
    if (!(length > 0)) continue
    const word = section.match(/^Lyric=(.*)$/m)?.[1]?.trim()
    if (word && !/^[Rr]$/.test(word)) notes.push({ at, length, text: word })
    at += length
  }
  return performance(480, tempos, [notes])
}

function sequence(data: Row, ext: string) {
  const tempos: Tempo[] = [],
    parts: Note[][] = []
  let ppq = 480,
    count = 0,
    size = 0
  function tempo(at: unknown, bpm: unknown) {
    tempos.push({ at: Number(at), bpm: Number(bpm) })
  }
  function part(notes: unknown, offset: unknown = 0) {
    const items: Note[] = []
    for (const n of objects(notes)) {
      const text = cleanText(n.lyric ?? n.lyrics)
      if (!text || n.enabled === false) continue
      if (++count > 100000 || (size += text.length) > 4000000) throw Error('Oversized vocal project')
      const at = Number(n.position ?? n.pos ?? n.tickOn ?? n.onset)
      const length = Number(n.duration ?? n.length ?? Number(n.tickOff) - at)
      items.push({ at: Number(offset) + at, length, text })
    }
    if (items.length) parts.push(items)
  }
  if (ext === 'ustx') {
    ppq = Number(data.resolution ?? 480)
    tempo(0, data.bpm)
    for (const t of objects(data.tempos)) tempo(t.position, t.bpm)
    for (const p of objects(data.voice_parts)) part(p.notes, p.position)
  } else if (ext === 'ufdata') {
    const project = object(data.project)
    for (const t of objects(project.tempos)) tempo(t.tickPosition, t.bpm)
    for (const track of objects(project.tracks)) part(track.notes)
  } else if (ext === 'vpr') {
    for (const t of objects(object(object(data.masterTrack).tempo).events))
      tempo(t.pos, Number(t.value) / 100)
    for (const track of objects(data.tracks)) for (const p of objects(track.parts)) part(p.notes, p.pos)
  } else if (ext === 'ppsf') {
    const doc = object(object(data.ppsf).project)
    const clock = object(doc.tempo)
    tempo(0, Number(clock.const) / 10000)
    for (const t of objects(clock.sequence)) tempo(t.tick, Number(t.value) / 10000)
    for (const track of objects(doc.dvl_track)) part(track.events)
  } else {
    ppq *= 1470000
    for (const t of objects(object(data.time).tempo ?? data.tempo))
      tempo(t.position, t.bpm ?? t.beatPerMinute)
    const library = new Map(objects(data.library).map((v) => [v.uuid, v.notes]))
    for (const track of objects(data.tracks)) {
      part(object(track.mainGroup).notes ?? track.notes, object(track.mainRef).blickOffset)
      for (const ref of objects(track.groups)) {
        if (typeof ref.groupID === 'string') part(library.get(ref.groupID), ref.blickOffset)
      }
    }
  }
  return performance(ppq, tempos, parts)
}

function scoreXml(raw: string, ext: string): LyricsData {
  const $ = load(raw, { xml: true })
  const tracks: Note[][] = [],
    tempos: Tempo[] = []
  let ppq = 480,
    lead = 0
  if (ext === 'vsqx') {
    const master = $('masterTrack')
    ppq = Number(master.find('resolution').text() || 480)
    const first = master.find('timeSig').first()
    lead =
      (Number(master.find('preMeasure').text()) * ppq * 4 * Number(first.find('nu,nume').text() || 4)) /
      Number(first.find('de,denomi').text() || 4)
    for (const t of master.children('tempo').toArray())
      tempos.push({
        at: Number($(t).children('t,posTick').text()),
        bpm: Number($(t).children('v,bpm').text()) / 100
      })
    for (const p of $('vsTrack > vsPart,vsTrack > musicalPart').toArray()) {
      const start = Number($(p).children('t,posTick').text())
      tracks.push(
        $(p)
          .children('note')
          .toArray()
          .map((n) => ({
            at: start + Number($(n).children('t,posTick').text()),
            length: Number($(n).children('dur,durTick').text()),
            text: $(n).children('y,lyric').text()
          }))
      )
    }
  } else if (ext === 'ccs' || ext === 'ccst') {
    ppq = 960
    const first = $('Song Beat Time').first()
    if (ext === 'ccs')
      lead = (ppq * 4 * Number(first.attr('Beats') || 4)) / Number(first.attr('BeatType') || 4)
    for (const t of $('Song Tempo Sound').toArray())
      tempos.push({ at: Number($(t).attr('Clock')), bpm: Number($(t).attr('Tempo')) })
    for (const p of $('Song Score').toArray())
      tracks.push(
        $(p)
          .children('Note')
          .toArray()
          .map((n) => ({
            at: Number($(n).attr('Clock')),
            length: Number($(n).attr('Duration')),
            text: $(n).attr('Lyric') ?? ''
          }))
      )
  } else {
    ppq = Number($('Division').first().text() || 480)
    const beats: Record<string, number> = {
      long: 16,
      breve: 8,
      whole: 4,
      half: 2,
      quarter: 1,
      eighth: 0.5,
      '16th': 0.25,
      '32nd': 0.125,
      '64th': 0.0625,
      '128th': 0.03125
    }
    for (const staff of $('Score > Staff').toArray()) {
      let base = 0,
        bar = 4 * ppq
      for (const m of $(staff).children('Measure').toArray()) {
        const measure = $(m),
          meter = measure.find('TimeSig').first()
        if (meter.length)
          bar = (ppq * 4 * Number(meter.find('sigN').text())) / Number(meter.find('sigD').text())
        const explicit = measure.attr('len')?.split('/').map(Number)
        for (const voice of (measure.children('voice').length
          ? measure.children('voice')
          : measure
        ).toArray()) {
          let at = base
          const verses = new Map<string, Note[]>()
          for (const el of $(voice).children().toArray()) {
            const item = $(el)
            if (el.name === 'Tempo') tempos.push({ at, bpm: Number(item.children('tempo').text()) * 60 })
            if (el.name !== 'Chord' && el.name !== 'Rest') continue
            const kind = item.children('durationType').text()
            const dots = Number(item.children('dots').text()) || 0
            const length = kind === 'measure' ? bar : ppq * beats[kind] * (2 - Math.pow(0.5, dots))
            if (!Number.isFinite(length)) throw Error('Invalid score duration')
            for (const l of item.children('Lyrics').toArray()) {
              const key = $(l).children('no').text()
              const verse = verses.get(key) ?? []
              verse.push({ at, length, text: $(l).children('text').text() })
              verses.set(key, verse)
            }
            at += length
          }
          tracks.push(...verses.values())
        }
        base += explicit?.length === 2 ? (ppq * 4 * explicit[0]) / explicit[1] : bar
      }
    }
  }
  return performance(ppq, tempos, tracks, lead)
}

export function vocalProject(buf: Buffer, ext: string) {
  const raw = ['vpr', 'ppsf', 'mscz'].includes(ext)
    ? archive(buf, ext)
    : decodeSongText(buf).replace(/\0+$/, '')
  if (ext === 'ust') return ust(raw)
  if (['vsqx', 'ccs', 'ccst', 'mscx', 'mscz'].includes(ext)) return scoreXml(raw, ext)
  return sequence(ext === 'ustx' ? yamlData(raw) : object(JSON.parse(raw)), ext)
}
