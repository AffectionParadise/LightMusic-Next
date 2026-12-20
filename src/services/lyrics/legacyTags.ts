import { open, type FileHandle } from 'node:fs/promises'
import type { ILyricsTag } from 'music-metadata'
import { decodeSongText } from './lyricEncoding'

async function read(file: FileHandle, pos: number, size: number) {
  if (size > 1000000 || pos < 0 || size < 0) throw Error('Invalid lyrics tag size')
  const b = Buffer.alloc(size)
  const { bytesRead } = await file.read(b, 0, size, pos)
  return b.subarray(0, bytesRead)
}

function slt(frame: Buffer): ILyricsTag | undefined {
  if (frame.length < 7 || frame[0] > 1 || ![1, 2].includes(frame[4]) || frame[5] !== 1) return
  const width = frame[0] ? 2 : 1
  let pos = 6
  function readString() {
    const start = pos
    while (pos + width <= frame.length) {
      if (!frame.readUIntLE(pos, width)) {
        const b = frame.subarray(start, pos)
        pos += width
        if (width === 1) return b.toString('latin1')
        return new TextDecoder(b[0] === 254 ? 'utf-16be' : 'utf-16le').decode(b)
      }
      pos += width
    }
    pos = frame.length
    return ''
  }
  const descriptor = readString()
  const syncText: ILyricsTag['syncText'] = []
  while (pos < frame.length && syncText.length < 50000) {
    const text = readString()
    if (pos + 4 > frame.length) return
    syncText.push({ text, timestamp: frame.readUInt32BE(pos) })
    pos += 4
  }
  return {
    descriptor,
    language: frame.toString('ascii', 1, 4),
    syncText,
    timeStampFormat: frame[4],
    contentType: 1
  }
}

async function v22(file: FileHandle) {
  const head = await read(file, 0, 10)
  const sync: ILyricsTag[] = []
  if (
    head.toString('ascii', 0, 3) !== 'ID3' ||
    head[3] !== 2 ||
    head[5] ||
    head.subarray(6).some((b) => b > 127)
  )
    return sync
  const size = head.subarray(6).reduce((n, b) => n * 128 + b, 0)
  const data = await read(file, 10, Math.min(size, 1000000))
  for (let pos = 0; pos + 6 <= data.length;) {
    const end = pos + 6 + data.readUIntBE(pos + 3, 3)
    if (end > data.length || data[pos] === 0) break
    if (data.toString('ascii', pos, pos + 3) === 'SLT') {
      const tag = slt(data.subarray(pos + 6, end))
      if (tag) sync.push(tag)
    }
    pos = end
  }
  return sync
}

async function lyrics3(file: FileHandle) {
  const { size } = await file.stat()
  const tail = await read(file, Math.max(0, size - 143), Math.min(143, size))
  const id1 = tail.length >= 128 && tail.subarray(-128, -125).toString() === 'TAG' ? 128 : 0
  const end = size - id1
  const footer = tail.subarray(0, tail.length - id1).toString('latin1')
  if (footer.endsWith('LYRICSEND')) {
    const n = Math.min(5111, end - 9)
    const data = await read(file, end - 9 - n, n)
    const begin = data.lastIndexOf('LYRICSBEGIN')
    if (begin >= 0) return decodeSongText(data.subarray(begin + 11))
  }
  const v2 = footer.match(/(\d{6})LYRICS200$/)
  if (!v2) return
  const data = await read(file, end - 15 - Number(v2[1]), Number(v2[1]))
  if (data.toString('ascii', 0, 11) !== 'LYRICSBEGIN') return
  for (let pos = 11; pos + 8 <= data.length;) {
    const m = data.toString('ascii', pos, pos + 8).match(/^([A-Z]{3})(\d{5})$/)
    if (!m) return
    const next = pos + 8 + Number(m[2])
    if (next > data.length) return
    if (m[1] === 'LYR') return decodeSongText(data.subarray(pos + 8, next))
    pos = next
  }
}

// Inspect bounded header/footer regions only. Never read an entire recording.
export async function legacyTags(path: string) {
  const file = await open(path, 'r')
  try {
    const sync = await v22(file)
    const text = await lyrics3(file)
    return { sync, text }
  } finally {
    await file.close()
  }
}
