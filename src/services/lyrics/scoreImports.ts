import { performance } from './vocalProjects'
import { objects, cleanText } from './structuredLyrics'
import { type Piece, words } from './importTimeline'
import { jsonImport } from './richImports'

export async function guitarPro(buf: Buffer, ext: string) {
  const header = buf.toString('latin1', 0, 30)
  if (
    ext === 'gp'
      ? !header.startsWith('PK\x03\x04')
      : ext === 'gpx'
        ? !/^BCF[ZS]/.test(header)
        : !header.includes('FICHIER GUITAR PRO')
  )
    throw Error('Invalid Guitar Pro score')
  if (ext === 'gpx' && header.startsWith('BCFZ') && buf.readUInt32LE(4) > 16000000)
    throw Error('Oversized GPX')
  if (ext === 'gp') {
    let size = 0,
      count = 0
    for (let p = buf.indexOf('PK\x01\x02'); p >= 0; p = buf.indexOf('PK\x01\x02', p + 4)) {
      size += buf.readUInt32LE(p + 24)
      if (size > 16000000 || ++count > 2048) throw Error('Oversized GP archive')
    }
    if (!count) throw Error('Missing GP directory')
  }
  const { importer, Settings } = await import('@coderline/alphatab')
  const settings = new Settings()
  settings.importer.beatTextAsLyrics = true
  const score = importer.ScoreLoader.loadScoreFromBytes(buf, settings)
  const tempo = [{ at: 0, bpm: score.tempo }]
  for (const bar of score.masterBars)
    for (const a of bar.tempoAutomations)
      tempo.push({ at: bar.start + a.ratioPosition * bar.calculateDuration(), bpm: a.value })
  const tracks = new Map<string, { at: number; length: number; text: string }[]>()
  for (const tr of score.tracks)
    for (const staff of tr.staves)
      for (const bar of staff.bars)
        for (const voice of bar.voices)
          for (const beat of voice.beats) {
            for (const [i, w] of beat.lyrics?.entries() ?? []) {
              if (!w) continue
              const id = [tr.index, staff.index, voice.index, i].join('-')
              const notes = tracks.get(id) ?? []
              notes.push({ at: beat.absolutePlaybackStart, length: beat.playbackDuration, text: w })
              tracks.set(id, notes)
            }
          }
  return performance(960, tempo, [...tracks.values()])
}

export function humdrum(raw: string) {
  const data = raw.split('\n'),
    cols = data.find((l) => l.startsWith('**'))?.split('\t') ?? []
  const text = cols.flatMap((v, i) => (/^\*\*(text|silbe)$/.test(v) ? [i] : []))
  const kern = cols.indexOf('**kern')
  const parts = text.map(() => [] as Piece[])
  if (kern < 0)
    return {
      lyric: data
        .filter((l) => !/^([!*=]|$)/.test(l))
        .map((l) => l.split('\t')[text[0]])
        .filter((w) => w && w !== '.')
        .join(' ')
        .replace(/- -?/g, '')
    }
  let time = 0,
    bpm = 120
  for (const line of data) {
    const data = line.split('\t'),
      note = data[kern]
    if (!note || /^[!=]/.test(note)) continue
    if (note.startsWith('*')) {
      if (/^\*MM\d/.test(note)) bpm = Number(note.slice(3))
      if (/^\*[\^xv+]/.test(note)) throw Error('Changing spines')
      continue
    }
    const len = note.match(/^(\d+)(\.*)/)
    if (!len) continue
    const duration = (240000 / bpm / (Number(len[1]) || 0.5)) * (2 - 2 ** -len[2].length)
    for (const [i, j] of text.entries()) {
      const word = data[j]
      if (word && word !== '.')
        parts[i].push({
          start: Math.round(time),
          end: Math.round(time + duration),
          text: word.replace(/^-|-$/g, '') + (word.endsWith('-') ? '' : ' ')
        })
    }
    time += duration
  }
  for (const row of parts) if (row.length) row[row.length - 1].text = row[row.length - 1].text.trimEnd()
  return words(parts)
}

export function noteworthy(raw: string) {
  if (!raw.startsWith('!NoteWorthyComposer')) throw Error('Invalid NWC')
  const lyrics: string[] = [],
    groups: Piece[][] = []
  const beats: Record<string, number> = {
    Whole: 4,
    Half: 2,
    '4th': 1,
    '8th': 0.5,
    '16th': 0.25,
    '32nd': 0.125,
    '64th': 0.0625
  }
  let aligned = true
  for (const staff of raw.split(/^\|AddStaff\b/m)) {
    const notes: { start: number; end: number }[] = []
    let bpm = 120,
      time = 0
    for (const row of staff.split('\n')) {
      if (row.startsWith('|Tempo|')) {
        bpm = Number(row.match(/\|Tempo:(\d+)/)?.[1])
        if (!bpm || /\|Base:(?!Quarter)/.test(row)) aligned = false
      }
      if (!/^\|(?:Note|Rest|Chord|RestChord)\|/.test(row)) continue
      const [duration, ...flags] = (row.match(/\|Dur:([^|]+)/)?.[1] ?? '').split(',')
      if (!beats[duration] || flags.some((f) => !['Dotted', 'DblDotted'].includes(f))) aligned = false
      const start = Math.round(time)
      time +=
        ((60000 * beats[duration]) / bpm) *
        (flags.includes('Dotted') ? 1.5 : flags.includes('DblDotted') ? 1.75 : 1)
      if (!row.startsWith('|Rest') && !row.includes('Lyric=Never'))
        notes.push({ start, end: Math.round(time) })
    }
    for (const m of staff.matchAll(/^\|Lyric\d+\|.*?Text:"((?:\\.|[^"\\])*)"/gm)) {
      const verse = m[1].replace(/\\r\\n|\\n/g, '\n').replace(/\\"/g, '"')
      lyrics.push(verse.replace(/\b-\b/g, ''))
      const tokens = verse.trim().split(/\s+|(?<=-)/)
      if (tokens.length !== notes.length || !tokens.length || !tokens[0]) {
        aligned = false
        continue
      }
      groups.push(
        tokens.map((t, i) => ({
          ...notes[i],
          text: t.endsWith('-') ? t.slice(0, -1) : t + (i === tokens.length - 1 ? '' : ' ')
        }))
      )
    }
  }
  return aligned && groups.length ? words(groups) : { lyric: lyrics.join('\n') }
}

export async function cdgProject(raw: string) {
  const { parse } = await import('smol-toml')
  const d = parse(raw)
  const groups: Piece[][] = []
  for (const part of objects(d.lyrics)) {
    if (!Array.isArray(part.sync)) continue
    const sync = part.sync,
      offset = Number(d.sync_offset ?? 0)
    let i = 0
    for (const line of cleanMultiline(part.text).split('\n')) {
      if (!line.trim() || line.trim() === '~') continue
      const tokens = line.trim().split(/\s+/)
      const parts: Piece[] = []
      for (const [j, t] of tokens.entries()) {
        const chunks = t.split('/')
        for (const [k, word] of chunks.entries())
          if (word) {
            parts.push({
              start: (Number(sync[i++]) + offset) * 10,
              text: word + (k === chunks.length - 1 && j < tokens.length - 1 ? ' ' : '')
            })
          }
      }
      groups.push(parts)
    }
    if (i !== sync.length) throw Error('Mismatched karaoke timing count')
  }
  return words(groups)
}

function cleanMultiline(v: unknown) {
  return typeof v === 'string' ? v.replace(/\r/g, '') : ''
}

// Restricted data-only EDN subset for clj-karaoke-lyrics. Ignore no trailing forms.
export function karaokeEdn(raw: string) {
  const token =
    /\s*(?:,\s*)?([{}[\]()]|"(?:\\.|[^"\\])*"|:[\w-]+|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?|true|false|nil)/y
  let n = 0
  function read(level: number): unknown {
    if (level > 20 || ++n > 300000) throw Error('Oversized EDN')
    const t = token.exec(raw)?.[1]
    if (!t) throw Error('Invalid EDN')
    if (t === '{' || t === '[' || t === '(') {
      const end = t === '{' ? '}' : t === '(' ? ')' : ']'
      const list: unknown[] = []
      while (true) {
        while (/[\s,]/.test(raw[token.lastIndex] ?? '')) token.lastIndex++
        if (raw[token.lastIndex] === end) {
          token.lastIndex++
          break
        }
        list.push(read(level + 1))
      }
      if (t !== '{') return list
      if (list.length % 2) throw Error('Invalid map')
      const map: Record<string, unknown> = Object.create(null)
      for (let i = 0; i < list.length; i += 2) map[cleanText(list[i])] = list[i + 1]
      return map
    }
    return t[0] === ':' ? t.slice(1) : t === 'nil' ? null : JSON.parse(t)
  }
  const data = read(0)
  if (raw.slice(token.lastIndex).trim()) throw Error('Invalid EDN tail')
  const result = jsonImport(data, 'edn')
  if (!result) throw Error('Missing karaoke events')
  return result
}
