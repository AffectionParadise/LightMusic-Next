import { performance, type VocalNote } from './vocalProjects'
import { decodeSongText } from './lyricEncoding'
import { voisona } from './binaryVocals'
import { legacySvip } from './legacySvip'

type Notes = VocalNote[]
type Changes = { at: number; bpm: number }[]
const invalid = (): never => {
  throw Error('Invalid vocal data')
}

function muta(b: Buffer) {
  let p = 4,
    bar = 1920
  const uint = () => {
    const n = b.readUInt32LE(p)
    p += 4
    return n
  }
  const marker = () => {
    if (b[p++] !== 10) invalid()
  }
  function array(read: () => void) {
    const n = uint()
    if (n > 100000) invalid()
    for (let i = 0; i < n; i++) {
      marker()
      read()
    }
  }
  const tempos: Changes = [],
    tracks: Notes[] = []
  array(() => tempos.push({ at: uint() | 0, bpm: uint() / 100 }))
  array(() => {
    const i = uint(),
      n = uint(),
      d = uint()
    if (i === 0) bar = (1920 * n) / d
  })
  for (const t of tempos) t.at += bar
  array(() => {
    const kind = uint(),
      count = uint()
    marker()
    p += 80
    for (let j = 0; j < count; j++) {
      marker()
      const start = uint()
      uint()
      if (kind === 3) {
        const size = uint()
        p += size
        continue
      }
      if (kind !== 2) invalid()
      p += 520
      const notes: Notes = []
      array(() => {
        const at = start + (uint() | 0),
          length = uint()
        p += 4
        const text = b.toString('utf16le', p, p + 16).split('\0')[0]
        p += 72
        notes.push({ at, length, text })
      })
      tracks.push(notes)
      for (let k = 0; k < 8; k++) {
        const size = uint()
        p += size * 9
      }
    }
  })
  marker()
  if (p !== b.length) invalid()
  return performance(480, tempos, tracks)
}

// Only scalar positions and length-delimited fields from the SVIP3 schema.
// Unknown protobuf fields are skipped without instantiating arbitrary types.
export function fields(b: Buffer) {
  let p = 0,
    count = 0
  const varint = () => {
    let n = 0
    for (let i = 0; i < 10; i++) {
      const byte = b.readUInt8(p++)
      if (i < 5) n |= (byte & 127) << (i * 7)
      if (byte < 128) return n
    }
    return invalid()
  }
  const values = new Map<number, Buffer[]>(),
    numbers = new Map<number, number>()
  while (p < b.length) {
    if (++count > 150000) invalid()
    const tag = varint(),
      key = tag >>> 3
    if (!key) invalid()
    switch (tag & 7) {
      case 0:
        numbers.set(key, varint())
        break
      case 1:
        p += 8
        break
      case 5:
        p += 4
        break
      case 2: {
        const length = varint()
        if (length < 0 || p + length > b.length) invalid()
        const arr = values.get(key) ?? []
        arr.push(b.subarray(p, p + length))
        p += length
        values.set(key, arr)
        break
      }
      default:
        invalid()
    }
  }
  if (p !== b.length) invalid()
  return {
    all: (i: number) => values.get(i) ?? [],
    n: (i: number) => numbers.get(i) ?? 0,
    str: (i: number) => values.get(i)?.[0].toString() ?? ''
  }
}

function svip3(b: Buffer) {
  const root = fields(b),
    tracks: Notes[] = []
  const tempos = root.all(4).map((t) => {
    const m = fields(t)
    return { at: m.n(1), bpm: m.n(2) / 100 }
  })
  for (const t of root.all(6)) {
    const any = fields(t)
    if (!any.str(1).endsWith('xstudio.proto.SingingTrack')) continue
    for (const tr of any.all(2))
      for (const pat of fields(tr).all(8)) {
        const m = fields(pat),
          lo = m.n(5),
          hi = lo + m.n(6),
          notes: Notes = []
        for (const item of m.all(8)) {
          const n = fields(item),
            pos = n.n(1),
            length = n.n(2)
          if (pos < lo || (hi > lo && pos + length > hi)) continue
          notes.push({ at: m.n(3) + pos, length, text: n.str(4), reading: n.str(5) })
        }
        tracks.push(notes)
      }
  }
  return performance(480, tempos, tracks)
}

function vx(b: Buffer) {
  if (b.toString('ascii', 0, 8) !== 'SMF2CLIP') invalid()
  const ppq = b.readUInt32BE(8) - 0x300000,
    tracks: Notes[] = [],
    tempo: Changes = []
  let p = 12
  while (p < b.length) {
    const labels: Buffer[][] = [],
      ns: Notes = []
    let index = -1,
      at = 0
    while (b[p] === 208 && b.readUInt16BE(p + 2) === 0x103) p += 16
    if (b.readUInt32BE(p) !== 0xf0200000) invalid()
    p += 16
    while (b.readUInt32BE(p) !== 0xf0210000) {
      const delta = b.readUInt32BE(p) - 0x400000
      if (delta < 0) invalid()
      at += delta
      p += 4
      const type = b.readUInt16BE(p)
      if (type === 0x4090) ns.push({ at, length: 0, text: '' })
      else if (type === 0x4080 && ns.length) ns.at(-1)!.length = at - ns.at(-1)!.at
      else if (b[p] === 208) {
        const code = b.readUInt16BE(p + 2)
        if (code === 0) tempo.push({ at, bpm: 1705032600 / b.readUInt32BE(p + 4) })
        if (code === 0x150) {
          const first = b[p + 1] < 144
          if (first) index = b.readUInt16BE(p + 4)
          if (index >= 0) (labels[index] ??= []).push(b.subarray(p + (first ? 6 : 4), p + 16))
        }
      } else invalid()
      p += b[p] === 208 ? 16 : 8
    }
    p += 16
    for (const [i, n] of ns.entries())
      n.text = Buffer.concat(labels[i] ?? [])
        .toString()
        .replace(/\0+$/, '')
    tracks.push(ns)
  }
  if (p !== b.length) invalid()
  return performance(ppq, tempo, tracks)
}

function vocalShifter(b: Buffer) {
  if (b.toString('ascii', 0, 4) !== 'VSPD' || b.toString('ascii', 8, 12) !== 'PRJP') invalid()
  const offsets: number[] = [],
    tracks: Notes[] = []
  for (let p = 8; p < b.length;) {
    const tag = b.toString('ascii', p, p + 4),
      size = b.readUInt32LE(p + 4)
    if (p + 8 + size > b.length) invalid()
    if (tag === 'ITMP' && size >= 280) offsets.push(b.readInt32LE(p + 276) + b.readDoubleLE(p + 280))
    if (tag === 'ITMD') {
      const notes: Notes = [],
        end = p + 8 + size,
        base = offsets[tracks.length] ?? 0
      let rate = 0
      for (let j = p + 8; j < end;) {
        const key = b.toString('ascii', j, j + 4),
          length = b.readUInt32LE(j + 4)
        if (j + 8 + length > end) invalid()
        if (key === 'Itmp') rate = b.readUInt32LE(j + 12)
        if (key === 'Labl' && rate > 0) {
          if (length % 96) invalid()
          for (let k = j + 8; k < j + 8 + length; k += 96) {
            const start = b.readUInt32LE(k),
              stop = b.readUInt32LE(k + 4)
            const label = b.subarray(k + 32, k + 96)
            notes.push({
              at: (base * 1000) / rate + start * 5,
              length: (stop - start) * 5,
              text: decodeSongText(label.subarray(0, label.includes(0) ? label.indexOf(0) : 64))
            })
          }
        }
        j += 8 + length
      }
      tracks.push(notes)
    }
    p += 8 + size
  }
  return performance(1000, [{ at: 0, bpm: 60 }], tracks)
}

export function binarySinging(b: Buffer, ext: string) {
  switch (ext) {
    case 'svip':
      return legacySvip(b)
    case 'svip3':
      return svip3(b)
    case 'vxf':
      return vx(b)
    case 'mtp':
      return muta(b)
    case 'vshp':
      return vocalShifter(b)
    default:
      return voisona(b, ext)
  }
}
