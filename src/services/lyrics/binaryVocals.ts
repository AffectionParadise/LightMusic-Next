import { performance } from './vocalProjects'
import { decodeSongText } from './lyricEncoding'

type Note = { at: number; length: number; text: string }
type Tempo = { at: number; bpm: number }

export function vsq(parts: string[], tempos: Tempo[], ppq: number, beats: number) {
  const tracks: Note[][] = []
  let lead = 0
  for (const raw of parts) {
    const sections = new Map<string, Map<string, string>>()
    let section = new Map<string, string>()
    for (const row of raw.split(/\r?\n/)) {
      const name = row.match(/^\[([^\]]+)\]/)?.[1]
      if (name) {
        section = new Map()
        sections.set(name, section)
      } else {
        const split = row.indexOf('=')
        if (split > 0) section.set(row.slice(0, split), row.slice(split + 1))
      }
    }
    const measures = Number(sections.get('Master')?.get('PreMeasure') ?? 0)
    if (measures > 0) lead = measures * ppq * beats
    const notes: Note[] = []
    for (const [tick, ids] of sections.get('EventList') ?? []) {
      for (const id of ids.split(',')) {
        const note = sections.get(id)
        if (note?.get('Type') !== 'Anote') continue
        const handle = sections.get(note.get('LyricHandle') ?? '')
        const lyric = handle?.get('L0')?.match(/^"([^"]*)"/)?.[1]
        if (lyric) notes.push({ at: Number(tick), length: Number(note.get('Length')), text: lyric })
      }
    }
    tracks.push(notes)
  }
  return performance(ppq, tempos, tracks, lead)
}

class Reader {
  pos = 0
  constructor(readonly bytes: Buffer) {}
  take(n: number) {
    if (n < 0 || this.pos + n > this.bytes.length) throw Error('Truncated vocal project')
    this.pos += n
    return this.bytes.subarray(this.pos - n, this.pos)
  }
  int() {
    return this.take(4).readInt32LE()
  }
  block() {
    return this.take(this.int())
  }
  count() {
    const n = this.int()
    if (n < 0 || n > 100000) throw Error('Invalid event count')
    return n
  }
  compressed() {
    const n = this.take(1)[0]
    if (n > 4) throw Error('Invalid value length')
    return n ? this.take(n).readUIntLE(0, n) : 0
  }
  string() {
    const end = this.bytes.indexOf(0, this.pos)
    if (end < 0 || end - this.pos > 4096) throw Error('Invalid property')
    return this.take(end - this.pos + 1)
      .subarray(0, -1)
      .toString()
  }
}

export function deepVocal(bytes: Buffer) {
  const r = new Reader(bytes)
  if (r.take(8).toString() !== 'SHARPKEY' || r.int() !== 5) throw Error('Not a DeepVocal score')
  r.take(36)
  const tempos: Tempo[] = [],
    tracks: Note[][] = []
  for (let n = r.count(); n; n--) tempos.push({ at: r.int(), bpm: r.int() / 100 })
  r.int()
  const meter = [4, 4, 4, 4]
  for (let n = r.count(); n; n--) {
    const measure = r.int() + 3,
      beats = r.int(),
      unit = r.int()
    if (measure >= 0 && measure < 4) meter.fill((beats * 4) / unit, measure)
  }
  const lead = meter.reduce((ticks, n) => ticks + n * 480, 0)
  for (let tr = r.count(); tr; tr--) {
    const type = r.int()
    r.block()
    r.take(14)
    const segments = r.count()
    for (let seg = 0; seg < segments; seg++) {
      const origin = r.int()
      r.int()
      r.block()
      r.block()
      if (type !== 0) continue
      r.int()
      const part: Note[] = []
      for (let j = r.count(); j; j--) {
        const at = origin + r.int(),
          length = r.int()
        r.take(8)
        const syllable = decodeSongText(r.block()),
          word = decodeSongText(r.block())
        part.push({ at, length, text: word || syllable })
        r.take(5)
        r.block()
        r.block()
        r.int()
        r.take(r.count() * 8)
        r.block()
        r.take(38)
        r.block()
        r.int()
      }
      tracks.push(part)
      for (let i = 0; i < 7; i++) r.block()
    }
  }
  return performance(480, tempos, tracks, lead)
}

type Tree = { name: string; props: Map<string, string | number | Buffer>; children: Tree[] }
function valueTree(input: Buffer) {
  const r = new Reader(input)
  let budget = 100000
  function parse(level: number): Tree {
    if (level > 40 || --budget < 0) throw Error('Oversized tree')
    const name = r.string()
    const props: Tree['props'] = new Map()
    for (let n = r.compressed(); n > 0; n--) {
      const key = r.string(),
        value = r.take(r.compressed()),
        v = value.subarray(1)
      if (value[0] === 1) props.set(key, v.readInt32LE())
      if (value[0] === 4) props.set(key, v.readDoubleLE())
      if (value[0] === 5) props.set(key, v.toString().replace(/\0$/, ''))
      if (value[0] === 6) props.set(key, Number(v.readBigInt64LE()))
      if (value[0] === 8) props.set(key, v)
    }
    const children: Tree[] = []
    for (let n = r.compressed(); n > 0; n--) children.push(parse(level + 1))
    return { name, props, children }
  }
  return parse(0)
}

// JUCE ValueTree. Only inspect the song metadata held in memory. Never
// instantiate the referenced plugin or deserialize executable objects.
export function voisona(bytes: Buffer, ext = 'tssln') {
  const root = valueTree(bytes)
  const expected =
    ext === 'tsmsln' ? 'MobileSongEditor' : ext === 'tssprj' ? 'StateInformation' : 'TSSolution'
  if (root.name !== expected) throw Error('Invalid solution')
  const tempos: Tempo[] = [],
    tracks: Note[][] = []
  const states: Tree[] = []
  if (ext === 'tssprj') states.push(root)
  for (const singer of root.children.filter((c) => c.name === 'MobileSinger')) {
    const embedded = singer.props.get('ModileSingerData')
    if (Buffer.isBuffer(embedded)) states.push(valueTree(embedded))
    for (const c of singer.children) states.push(...(c.name === 'StateInformation' ? [c] : c.children))
  }
  for (const track of root.children.find((c) => c.name === 'Tracks')?.children ?? []) {
    const data = track.props.get('PluginData')
    if (!Buffer.isBuffer(data) || track.props.get('Type') !== 0) continue
    const state = valueTree(data.subarray(data.toString('ascii', 0, 3) === 'VST' ? 48 : 0))
    states.push(state)
  }
  for (const state of states) {
    if (state.name !== 'StateInformation') continue
    for (const song of state.children.filter((c) => c.name === 'Song')) {
      if (!tempos.length)
        for (const t of song.children.find((c) => c.name === 'Tempo')?.children ?? [])
          tempos.push({ at: Number(t.props.get('Clock')), bpm: Number(t.props.get('Tempo')) })
      const notes: Note[] = []
      for (const n of song.children.find((c) => c.name === 'Score')?.children ?? []) {
        const text = n.props.get('Lyric')
        if (n.name === 'Note' && typeof text === 'string')
          notes.push({ at: Number(n.props.get('Clock')), length: Number(n.props.get('Duration')), text })
      }
      tracks.push(notes)
    }
  }
  return performance(960, tempos, tracks)
}
