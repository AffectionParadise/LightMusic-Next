import { performance } from './vocalProjects'

// Read NRBF as inert records. Never resolve CLR classes, load assemblies or
// invoke constructors. Only note and tempo members contribute to the result.
type Value = number | string | { ref: number }
type Schema = { name: string; keys: string[]; types: number[] }
type Item = { schema: Schema; values: Value[] }
const bad = (): never => {
  throw Error('Invalid SVIP record')
}
export function legacySvip(b: Buffer) {
  let p = 0,
    budget = 350000
  function take(n: number) {
    if (!Number.isSafeInteger(n) || n < 0 || p + n > b.length) bad()
    p += n
    return b.subarray(p - n, p)
  }
  const byte = () => take(1)[0],
    int = () => take(4).readInt32LE()
  function string() {
    let n = 0
    for (let i = 0; i < 4; i++) {
      const c = byte()
      n += (c & 127) * 2 ** (7 * i)
      if (c < 128) return take(n).toString()
    }
    return bad()
  }
  if (string() !== 'SVIP' || !/^[\d.]+$/.test(string()) || byte() !== 0) bad()
  take(16)
  const schemas = new Map<number, Schema>(),
    items = new Map<number, Item>(),
    strings = new Map<number, string>()
  function primitive(id: number, n = 1) {
    const size = [0, 1, 1, 0, 0, 0, 8, 2, 4, 8, 1, 4, 8, 8, 2, 4, 8][id]
    if (!size) bad()
    const value = take(size * n)
    return n === 1 && id === 8 ? value.readInt32LE() : 0
  }
  function extra(type: number) {
    if (type === 0 || type === 7) {
      const t = byte()
      return type === 0 ? t : 0
    }
    if (type === 3 || type === 4) {
      string()
      if (type === 4) int()
    }
    if (type > 7) bad()
    return 0
  }
  function entry(tag: number, depth: number): Value {
    if (--budget < 0 || depth > 48) bad()
    if (tag === 9) return { ref: int() }
    if (tag === 6) {
      const ref = int()
      strings.set(ref, string())
      return { ref }
    }
    if (tag === 8) return primitive(byte())
    if (tag === 10) return 0
    if (tag === 12) {
      int()
      string()
      return 0
    }
    if (tag === 1 || tag === 4 || tag === 5) {
      const id = int()
      let schema: Schema
      if (tag === 1) schema = schemas.get(int()) ?? bad()
      else {
        const name = string(),
          n = int()
        if (n < 0 || n > 512) bad()
        const keys = Array.from({ length: n }, string),
          types = Array.from(take(n), extra)
        if (tag === 5) int()
        schema = { name, keys, types }
        schemas.set(id, schema)
      }
      const values = schema.types.map((t) => (t ? primitive(t) : entry(byte(), depth + 1)))
      items.set(id, { schema, values })
      return { ref: id }
    }
    if (tag === 7 || tag === 15 || tag === 16 || tag === 17) {
      const id = int()
      if (tag === 7 && (byte() !== 0 || int() !== 1)) bad()
      const n = int()
      if (n < 0 || n > 4000000) bad()
      const type = tag === 7 ? extra(byte()) : tag === 15 ? byte() : 0
      if (type) primitive(type, n)
      else {
        const values: Value[] = []
        for (let i = 0; i < n;) {
          const t = byte()
          if (t === 13 || t === 14) {
            const run = t === 13 ? byte() : int()
            if (run < 1 || i + run > n) bad()
            i += run
          } else {
            values.push(entry(t, depth + 1))
            i++
          }
        }
        items.set(id, { schema: { name: 'array', keys: [], types: [] }, values })
      }
      return { ref: id }
    }
    return bad()
  }
  while (p < b.length && b[p] !== 11) entry(byte(), 0)
  if (byte() !== 11) bad()
  const member = (it: Item, k: string) => it.values[it.schema.keys.indexOf(k)]
  const tempos: { at: number; bpm: number }[] = [],
    notes = new Map<number, { at: number; length: number; text: string }>()
  let chars = 0
  for (const [id, it] of items) {
    if (it.schema.name.endsWith('.SongTempo'))
      tempos.push({ at: Number(member(it, '_pos')), bpm: Number(member(it, '_tempo')) / 100 })
    if (!it.schema.name.endsWith('.Note')) continue
    const lyr = member(it, '_lyric'),
      text = typeof lyr === 'object' ? strings.get(lyr.ref) : undefined
    if (!text) continue
    if ((chars += text.length) > 4000000) bad()
    notes.set(id, { at: Number(member(it, '_startPos')), length: Number(member(it, '_widthPos')), text })
  }
  const tracks = []
  for (const it of items.values()) {
    if (it.schema.name !== 'array') continue
    const track = []
    for (const v of it.values)
      if (typeof v === 'object' && notes.has(v.ref)) {
        track.push(notes.get(v.ref)!)
        notes.delete(v.ref)
      }
    if (track.length) tracks.push(track)
  }
  return performance(480, tempos, [...tracks, [...notes.values()]])
}
