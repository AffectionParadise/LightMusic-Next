import { load } from 'cheerio'
import { unzipSync } from 'fflate'
import { zstdDecompressSync } from 'node:zlib'
import { cleanText, objects } from './structuredLyrics'
import { number, record, sec, type RecordValue } from './importTimeline'
import { performance, type VocalNote } from './vocalProjects'
import { decodeSongText } from './lyricEncoding'

type Notes = VocalNote[]
const list = (o: unknown) => (Array.isArray(o) ? objects(o) : objects(Object.values(record(o))))
const tokens = (v: unknown) => (Array.isArray(v) ? v : cleanText(v).trim().split(/\s+/))
const limit = 4000000

// Only the project metadata is needed, never extract waveforms, plugins, etc.
export function projectEntry(buf: Buffer, entry: string) {
  let count = 0,
    found = false
  const files = unzipSync(buf, {
    filter(f) {
      if (++count > 4096) throw Error('Archive too large')
      if (f.name !== entry) return false
      if (found || !f.originalSize || f.originalSize > limit) throw Error('Invalid project entry')
      found = true
      return true
    }
  })
  if (!found) throw Error('Missing project entry')
  return Buffer.from(files[entry])
}
async function projectData(buf: Buffer, ext: string): Promise<unknown> {
  const entries: Record<string, string> = {
    vfp: 'project.json',
    vprx: 'Project/sequence.json',
    vog: 'chart.json',
    ps_project: 'config.json'
  }
  if (entries[ext]) buf = projectEntry(buf, entries[ext])
  if (ext === 'tlpx' || buf.toString('ascii', 0, 5) === 'ACEP2') {
    if (ext !== 'tlpx') {
      const start = Number(buf.readBigUInt64LE(8)),
        size = Number(buf.readBigUInt64LE(16))
      if (start < 32 || start + size > buf.length) throw Error('Bad project header')
      buf = zstdDecompressSync(buf.subarray(start, start + size), { maxOutputLength: limit })
    }
    const { decode } = await import('cbor2')
    return decode(buf, { maxDepth: 32 })
  }
  const raw = decodeSongText(buf).replace(/\0+$/, '').trim()
  if (ext === 'aisp') {
    const i = raw.indexOf('\n')
    return { tempo: JSON.parse(raw.slice(0, i)).tempo, tracks: JSON.parse(raw.slice(i + 1)).tracks }
  }
  const doc = JSON.parse(raw)
  if ((ext === 'acep' || ext === 'acet') && typeof doc.content === 'string') {
    if (doc.version === 1 || doc.version === 2) throw Error('Protected project')
    return JSON.parse(
      zstdDecompressSync(Buffer.from(doc.content, 'base64'), { maxOutputLength: limit }).toString()
    )
  }
  return doc
}

export function openSvip(data: RecordValue) {
  const changes = objects(data.SongTempoList).map((t) => ({ at: number(t.Position), bpm: number(t.BPM) }))
  const tracks = objects(data.TrackList)
    .filter((tr) => tr.Type === 'Singing')
    .map((tr) =>
      objects(tr.NoteList).map((n) => ({
        at: number(n.StartPos),
        length: number(n.Length),
        text: cleanText(n.Lyric),
        reading: cleanText(n.Pronunciation)
      }))
    )
  for (const track of tracks)
    for (let i = 1; i < track.length; i++) {
      const prev = track[i - 1],
        next = track[i]
      if (/\p{Script=Latin}$/u.test(prev.text) && /^\p{Script=Latin}/u.test(next.text)) prev.text += ' '
    }
  return performance(480, changes, tracks)
}

function diffSinger(input: unknown) {
  const tracks: Notes[] = []
  for (const s of objects(Array.isArray(input) ? input : [input])) {
    const lyric = tokens(s.text),
      notes = tokens(s.note_seq),
      slur = tokens(s.note_slur),
      duration = tokens(s.note_dur ?? s.note_dur_seq)
    if (!s.text || notes.length !== duration.length) throw Error('Invalid DiffSinger labels')
    const track: Notes = []
    let index = -1,
      at = number(s.offset ?? 0)
    for (const [i, n] of notes.entries()) {
      const begin = sec(at)
      at += number(duration[i])
      if (Number(slur[i]) !== 1) index++
      const text = cleanText(lyric[index])
      if (!text || /^(?:SP|AP|rest)$/i.test(text) || n === 'rest') continue
      const prev = track.at(-1)
      if (Number(slur[i]) === 1 && prev) prev.length = sec(at) - prev.at
      else track.push({ at: begin, length: sec(at) - begin, text })
    }
    tracks.push(track)
  }
  return performance(1000, [{ at: 0, bpm: 60 }], tracks)
}

function notation(raw: string, ext: string) {
  if (ext === 'nn') {
    const [info, count, ...entries] = raw.trim().split(/\r?\n/)
    const [bpm, , , , version] = info.split(/\s+/).map(Number)
    const notes = entries.slice(0, Number(count)).map((s) => {
      const [text, reading, start, dur] = s.trim().split(/\s+/)
      return { at: Number(start), length: Number(dur), text, reading }
    })
    if (notes.length !== Number(count) || !(bpm > 0)) throw Error('Invalid NN')
    return performance(version === 19 ? 8 : 16, [{ at: 0, bpm }], [notes])
  }
  const $ = load(raw, { xml: true })
  if (ext === 'xvsq') {
    const pre = Number($('PreMeasure').first().text() || 0)
    const beats =
      (Number($('Numerator').first().text() || 4) * 4) / Number($('Denominator').first().text() || 4)
    const tempos = $('TempoTableEntry')
      .toArray()
      .map((t) => ({
        at: Number($(t).children('Time').text()),
        bpm: 60000000 / Number($(t).children('Tempo').text())
      }))
    return performance(
      480,
      tempos,
      $('VsqTrack')
        .toArray()
        .map((t) =>
          $(t)
            .find('VsqEvent')
            .toArray()
            .map((e) => ({
              at: Number($(e).children('Clock').text()),
              length: Number($(e).find('ID > Length').text()),
              text: $(e).find('LyricHandle L0 Phrase').text()
            }))
        ),
      480 * pre * beats
    )
  }
  const tempo = $('Tempo')
    .toArray()
    .map((t) => ({ at: Number($(t).children('pos').text()), bpm: Number($(t).children('bpm').text()) }))
  return performance(
    Number($('Resolution').first().text() || 480),
    tempo,
    $('NoteTrack')
      .toArray()
      .map((t) =>
        $(t)
          .find('Note')
          .toArray()
          .map((n) => ({
            at: Number($(n).children('pos').text()),
            length: Number($(n).children('duration').text()),
            text: $(n).children('lyric').text()
          }))
      )
  )
}

export async function singingImport(buf: Buffer, ext: string) {
  if (['nn', 'vspx', 'xvsq'].includes(ext)) return notation(decodeSongText(buf), ext)
  const input = await projectData(buf, ext)
  if (ext === 'ds') return diffSinger(input)
  const root = record(input)
  const data = ext === 'dspx' ? record(root.content) : ext === 'vvproj' ? record(root.song) : root
  const tracks: Notes[] = [],
    tempo: { at: number; bpm: number }[] = []
  let ppq = 480
  function part(rows: unknown, offset = 0, low = -Infinity, high = Infinity) {
    const notes: Notes = []
    for (const n of list(rows)) {
      const pos = number(n.pos ?? n.start ?? n.s ?? n.ticks ?? n.on ?? n.position)
      const duration = number(n.dur ?? n.duration ?? n.l ?? n.len ?? n.length ?? n.durationTicks)
      const start = Math.max(low, pos),
        end = Math.min(high, pos + duration)
      if (end <= start) continue
      let text = cleanText(n.lyric ?? n.ly ?? n.name)
      const span = (ext === 'acep' || ext === 'acet') && text.match(/#(\d+)$/)
      if (span) text = span[1] === '1' ? text.slice(0, -span[0].length) : '+'
      const prev = notes.at(-1)
      if (text === '+' || text === '-') {
        if (prev && prev.at + prev.length === offset + start) prev.length += end - start
        continue
      }
      notes.push({
        at: offset + start,
        length: end - start,
        text,
        reading: cleanText(n.pronunciation ?? n.rom ?? n.py ?? n.syllable)
      })
    }
    if (notes.length) tracks.push(notes)
  }
  if (ext === 'ps_project' || ext === 'ace') {
    ppq = 1000
    tempo.push({ at: 0, bpm: 60 })
    for (const tr of objects(data.tracks).length ? objects(data.tracks) : [data]) {
      const notes: Notes = []
      for (const n of objects(tr.notes)) {
        const at = sec(n.start_time),
          end = sec(n.end_time)
        const prev = notes.at(-1)
        if (prev && number(n.grapheme_index) > 0) prev.length = end - prev.at
        else notes.push({ at, length: end - at, text: cleanText(n.word ?? n.lyric ?? n.readLyric) })
      }
      tracks.push(notes)
    }
  } else if (ext === 'vog' || ext === 'y77') {
    ppq = ext === 'vog' ? 480 : 16
    tempo.push({ at: 0, bpm: number(data.bpm0 ?? data.bpm) })
    for (const u of ext === 'vog' ? objects(data.utts) : [data]) part(u.notes)
  } else if (ext === 'vfp') {
    tempo.push({ at: 0, bpm: number(data.tempo) })
    for (const tr of list(data.trackBank))
      for (const clip of list(tr.clipBank)) {
        part(clip.noteBank, 480 * (number(clip.startQuarter ?? 0) - number(clip.offsetQuarter ?? 0)))
      }
  } else {
    const tempos =
      ext === 'vprx'
        ? record(record(data.masterTrack).tempo).events
        : ext === 'dspx'
          ? record(data.timeline).tempos
          : (data.tempos ?? data.tempo)
    if (ext === 'aisp') ppq = 32
    if (ext === 'vvproj') ppq = number(data.tpqn ?? 480)
    for (const t of objects(tempos)) {
      tempo.push({
        at: number(t.pos ?? t.position ?? t.start_128),
        bpm: number(t.bpm ?? t.tempo_float ?? t.value) / (ext === 'vprx' ? 100 : 1)
      })
    }
    for (const tr of list(data.tracks)) {
      if (ext === 'vvproj') {
        part(tr.notes)
        continue
      }
      for (const p of objects(tr.clips ?? tr.parts ?? tr.patterns ?? tr.im)) {
        if (ext === 'dspx') {
          const time = record(p.time),
            from = number(time.clipStart ?? 0)
          part(
            p.notes,
            number(time.pos) - from,
            from,
            from + number(time.clipLen ?? time.length ?? Infinity)
          )
        } else {
          const from = number(p.clipPos ?? 0)
          part(p.notes ?? p.n, number(p.pos ?? p.s ?? 0), from, from + number(p.clipDur ?? Infinity))
        }
      }
    }
  }
  return performance(ppq, tempo, tracks)
}
