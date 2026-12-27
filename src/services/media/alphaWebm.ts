import { open, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import type { MovieFormat } from '../../shared/lyricMovie'

// This writer only accepts the two matching VP9 profile 0 IVF streams and the
// optional 48 kHz stereo Opus stream produced in the private export directory.
// https://www.matroska.org/technical/elements.html (AlphaMode, BlockAdditional)
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('encoder')
}

function uint(n: number, size = Math.max(1, Math.ceil(Math.log2(n + 1) / 8))) {
  const b = Buffer.alloc(size)
  b.writeUIntBE(n, 0, size)
  return b
}

function size(n: number, width = Math.max(1, Math.ceil(Math.log2(n + 2) / 7))) {
  const b = uint(n, width)
  b[0] |= 128 >> (width - 1)
  return b
}

function element(id: number, ...parts: Buffer[]) {
  return Buffer.concat([uint(id), size(parts.reduce((n, b) => n + b.length, 0)), ...parts])
}

const num = (id: number, n: number) => element(id, uint(n))
const str = (id: number, s: string) => element(id, Buffer.from(s))
function real(id: number, n: number) {
  const b = Buffer.alloc(8)
  b.writeDoubleBE(n)
  return element(id, b)
}

const header = element(0x1a45dfa3, num(0x4286, 1), num(0x42f7, 1), num(0x42f2, 4), num(0x42f3, 8),
  str(0x4282, 'webm'), num(0x4287, 4), num(0x4285, 2))
const clusterId = 0x1f43b675
const cuesId = 0x1c53bb6b
const seek = (at: number) => element(0x114d9b74, element(0x4dbb, num(0x53ab, cuesId), element(0x53ac, uint(at, 6))))

// Limit I/O calls for long interludes. Never buffer an entire recording.
function reader(file: FileHandle) {
  let pending = Buffer.alloc(0)
  return async (n: number) => {
    if (pending.length < n) {
      const next = Buffer.allocUnsafe(Math.max(65536, n))
      pending.copy(next)
      let at = pending.length
      do {
        const { bytesRead } = await file.read(next, at, next.length - at)
        check(bytesRead > 0)
        at += bytesRead
      } while (at < n)
      pending = next.subarray(0, at)
    }
    const chunk = pending.subarray(0, n)
    pending = pending.subarray(n)
    return chunk
  }
}

async function ivf(file: FileHandle, { width, height, frames, fps }: MovieFormat) {
  const read = reader(file)
  const h = await read(32)
  // qtdemux has no frame interval to measure for a single picture. Some
  // versions then publish 25/1. The sole PTS must still be zero.
  const rate = h.readUInt32LE(16), scale = h.readUInt32LE(20)
  check(h.toString('ascii', 0, 4) === 'DKIF' && h.readUInt16LE(6) === 32 && h.toString('ascii', 8, 12) === 'VP90' &&
    h.readUInt16LE(12) === width && h.readUInt16LE(14) === height &&
    scale > 0 && (rate === fps * scale || (frames === 1 && rate === 25 * scale)) && h.readUInt32LE(24) === frames)
  let remaining = (await file.stat()).size - 32
  return async (i: number) => {
    const block = await read(12)
    const length = block.readUInt32LE()
    remaining -= length + 12
    check(length && length <= 16 * 1024 * 1024 && block.readBigUInt64LE(4) === BigInt(i) &&
      remaining >= 0 && (i < frames - 1 || !remaining))
    const data = await read(length)
    // No hidden, reordered or show-existing frames. Both streams must use the same sync points.
    check((data[0] & 0xfa) === 0x82)
    return { data, key: !(data[0] & 4) }
  }
}

// Ogg supplies the encoder's real pre-skip and end position. Do not invent
// either from elapsed wall time, or expose the encoder's file comments.
async function* opus(file: FileHandle, samples: number) {
  const read = reader(file)
  let remaining = (await file.stat()).size
  let seq = 0, end = false, length = 0, preSkip = 0
  const pieces: Buffer[] = []
  while (remaining) {
    const h = await read(27)
    check(!end && h.toString('ascii', 0, 4) === 'OggS' && !h[4] &&
      h.readUInt32LE(18) === seq++ && !!(h[5] & 1) === !!pieces.length)
    const sizes = await read(h[26])
    remaining -= 27 + sizes.length
    end = !!(h[5] & 4)
    if (end) check(h.readBigUInt64LE(6) === BigInt(samples + preSkip))
    for (const n of sizes) {
      remaining -= n
      length += n
      check(length <= 65536 && remaining >= 0)
      pieces.push(await read(n))
      if (n < 255) {
        const b = Buffer.concat(pieces, length)
        if (seq === 1 && b.length === 19) preSkip = b.readUInt16LE(10)
        yield b
        pieces.length = length = 0
      }
    }
  }
  check(end && !pieces.length)
}

function block(track: number, offset: number, data: Buffer) {
  const h = Buffer.alloc(4)
  h[0] = 0x80 | track
  h.writeInt16BE(offset, 1)
  return element(0xa1, h, data)
}

export async function muxAlphaWebm(dir: string, format: MovieFormat, audio: boolean, signal: AbortSignal) {
  const { width, height, fps, frames } = format
  const files: FileHandle[] = []
  const use = async (name: string, mode = 'r') => {
    const file = await open(join(dir, name), mode)
    files.push(file)
    return file
  }
  try {
    signal.throwIfAborted()
    const color = await ivf(await use('color.ivf'), format)
    const alpha = await ivf(await use('alpha.ivf'), format)
    const samples = frames * (48000 / fps)
    const packets = audio ? opus(await use('sound.ogg'), samples) : undefined
    const packet = async () => {
      const data = (await packets!.next()).value
      check(data?.length)
      return data
    }
    let preSkip = 0
    const tracks = [element(0xae, num(0xd7, 1), num(0x73c5, 1), num(0x83, 1), num(0x9c, 0),
      str(0x86, 'V_VP9'), num(0x23e383, Math.round(1e9 / fps)), num(0x55ee, 1),
      element(0xe0, num(0xb0, width), num(0xba, height), num(0x53c0, 1)))]
    if (packets) {
      const head = await packet()
      check(head.length === 19 && head.toString('ascii', 0, 8) === 'OpusHead' && head[9] === 2 &&
        head[18] === 0 && (await packet()).toString('ascii', 0, 8) === 'OpusTags')
      preSkip = head.readUInt16LE(10)
      tracks.push(element(0xae, num(0xd7, 2), num(0x73c5, 2), num(0x83, 2), num(0x9c, 0),
        str(0x86, 'A_OPUS'), element(0x63a2, head), num(0x56aa, Math.round(preSkip * 1e9 / 48000)),
        num(0x56bb, 80000000), element(0xe1, real(0xb5, 48000), num(0x9f, 2))))
    }
    const out = await use('encoded.webm', 'wx')
    let position = 0
    async function write(b: Buffer, at = position) {
      for (let p = 0; p < b.length;) {
        const { bytesWritten } = await out.write(b, p, b.length - p, at + p)
        check(bytesWritten > 0)
        p += bytesWritten
      }
      position = Math.max(position, at + b.length)
    }
    await write(Buffer.concat([header, uint(0x18538067), size(0, 6)]))
    const start = position
    await write(seek(0))
    await write(element(0x1549a966, num(0x2ad7b1, 1000000), str(0x4d80, 'LightMusic'),
      str(0x5741, 'LightMusic'), real(0x4489, frames * 1000 / fps)))
    await write(element(0x1654ae6b, ...tracks))

    const cues: Buffer[] = []
    let cluster = 0, base = 0, previous = 0, played = 0
    const endCluster = () => write(size(position - cluster - 10, 6), cluster + 4)
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted()
      const rgb = await color(i), mask = await alpha(i)
      const time = Math.round(i * 1000 / fps)
      check(rgb.key === mask.key && (i % (2 * fps) !== 0 || rgb.key))
      if (rgb.key) {
        if (i) await endCluster()
        cluster = position
        base = time
        cues.push(element(0xbb, num(0xb3, base), element(0xb7, num(0xf7, 1), num(0xf1, cluster - start))))
        await write(Buffer.concat([uint(clusterId), size(0, 6), num(0xe7, base)]))
      }
      const ref = rgb.key ? Buffer.alloc(0) : element(0xfb, Buffer.from([previous - time]))
      await write(element(0xa0, block(1, time - base, rgb.data), ref,
        element(0x75a1, element(0xa6, num(0xee, 1), element(0xa5, mask.data)))))
      previous = time
      // 20 ms packets. Trim Opus lookahead and the final fractional packet.
      const until = i + 1 === frames ? samples + preSkip : (i + 1) * (48000 / fps)
      while (packets && played < until) {
        const data = await packet()
        const padding = Math.max(0, played + 960 - samples - preSkip)
        const trim = padding ? element(0x75a2, uint(Math.round(padding * 1e9 / 48000), 4)) : Buffer.alloc(0)
        await write(element(0xa0, block(2, played / 48 - base, data), trim))
        played += 960
      }
    }
    if (packets) check((await packets.next()).done)
    await endCluster()
    await write(seek(position - start), start)
    await write(element(cuesId, ...cues))
    await write(size(position - start, 6), start - 6)
    signal.throwIfAborted()
    await out.sync()
  } finally {
    await Promise.all(files.map(f => f.close()))
  }
}
