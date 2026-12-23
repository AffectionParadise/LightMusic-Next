import { open, rename, unlink, type FileHandle } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, extname, join } from 'node:path'
import {
  lyricBand,
  movieSampleRate,
  movieSeconds,
  movieSizes,
  movieRates,
  type MovieFormat
} from '../../shared/lyricMovie'

const bytes = (value: string) => Buffer.from(value, 'ascii')
const u32 = (...values: number[]) => {
  const b = Buffer.alloc(values.length * 4)
  values.forEach((v, i) => b.writeUInt32BE(v, i * 4))
  return b
}
const u16 = (...values: number[]) => {
  const b = Buffer.alloc(values.length * 2)
  values.forEach((v, i) => b.writeUInt16BE(v, i * 2))
  return b
}
function box(type: string, ...parts: Buffer[]) {
  const size = 8 + parts.reduce((sum, b) => sum + b.length, 0)
  return Buffer.concat([u32(size), bytes(type), ...parts], size)
}
const fileType = box('ftyp', bytes('qt  '), u32(0x200), bytes('qt  '))
const matrix = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 1 << 30)
// QuickTime Animation, 32-bit ARGB. Encode independent scanlines, with a
// full-frame header on every sample. A run cannot cross a row boundary.
export function rgbaFrame(data: Uint8Array, width: number, height: number, firstRow?: number) {
  const rows = data.byteLength / (width * 4)
  const top = firstRow ?? height - rows
  if (
    !(data instanceof Uint8Array) ||
    !Number.isSafeInteger(rows) ||
    !Number.isSafeInteger(top) ||
    top < 0 ||
    top + rows > height ||
    (firstRow === undefined && rows !== height && rows !== lyricBand(height))
  )
    throw Error('Invalid RGBA frame')
  const stride = 2 + Math.ceil(width / 127) * 5
  const frame = Buffer.allocUnsafe(7 + stride * (height - rows) + (width * 5 + 2) * rows)
  frame.writeUInt16BE(0, 4)
  const aligned = data.byteOffset % 4 ? Uint8Array.from(data) : data
  const rgba = new Uint32Array(aligned.buffer, aligned.byteOffset, width * rows)
  let out = 6
  const pixel = (index: number) => {
    const p = index * 4
    frame[out++] = data[p + 3]
    frame[out++] = data[p]
    frame[out++] = data[p + 1]
    frame[out++] = data[p + 2]
  }
  // Each sample is independently seekable. Explicit transparent runs also
  // clear pixels when a decoder reuses its output surface across frames.
  function transparent(count: number) {
    if (!count) return
    const start = out
    frame[out++] = 1
    for (let left = width; left > 0; left -= 127) {
      const run = Math.min(127, left)
      frame[out++] = run === 1 ? 1 : 256 - run
      frame.writeUInt32BE(0, out)
      out += 4
    }
    frame[out++] = 255
    frame.fill(frame.subarray(start, out), out, start + count * stride)
    out = start + count * stride
  }
  transparent(top)
  for (let row = 0; row < rows; row++) {
    const end = (row + 1) * width
    frame[out++] = 1
    for (let x = row * width; x < end;) {
      let count = 1
      while (count < 127 && x + count < end && rgba[x] === rgba[x + count]) count++
      if (count > 1) {
        frame[out++] = 256 - count
        pixel(x)
        x += count
      } else {
        const first = x++
        while (x < end && x - first < 127 && (x + 1 === end || rgba[x] !== rgba[x + 1])) x++
        frame[out++] = x - first
        for (let i = first; i < x; i++) pixel(i)
      }
    }
    frame[out++] = 255
  }
  transparent(height - top - rows)
  frame[out++] = 0
  frame.writeUInt32BE(out, 0)
  return frame.subarray(0, out)
}

export function testAlphaEncoder() {
  const pixels = Uint8Array.of(0, 0, 0, 0, 10, 20, 30, 128)
  const sample = rgbaFrame(pixels, 2, 1)
  return sample.equals(Buffer.from([0, 0, 0, 18, 0, 0, 1, 2, 0, 0, 0, 0, 128, 10, 20, 30, 255, 0]))
}

const mediaStart = fileType.length + 16
function u64(n: number) {
  const b = Buffer.alloc(8)
  b.writeBigUInt64BE(BigInt(n))
  return b
}
function dataHeader(bytesWritten: number) {
  return Buffer.concat([u32(1), bytes('mdat'), u64(bytesWritten + 16)])
}
function sampleTable(description: Buffer, count: number, offset: number, sizes?: number[]) {
  const lengths = Buffer.alloc(sizes ? sizes.length * 4 : 0)
  sizes?.forEach((size, i) => lengths.writeUInt32BE(size, i * 4))
  // Each video frame and PCM sample is a sync sample. An absent stss means all are seekable.
  return box(
    'stbl',
    box('stsd', u32(0, 1), description),
    box('stts', u32(0, 1, count, 1)),
    box('stsc', u32(0, 1, 1, count, 1)),
    box('stsz', u32(0, sizes ? 0 : 4, count), lengths),
    offset > 0xffffffff ? box('co64', u32(0, 1), u64(offset)) : box('stco', u32(0, 1, offset))
  )
}
function movieIndex({ width, height, fps, frames }: MovieFormat, sizes: number[], audioBytes: number) {
  const duration = frames * (movieSampleRate / fps)
  const header = box(
    'mvhd',
    u32(0, 0, 0, movieSampleRate, duration),
    u32(65536),
    u16(256),
    Buffer.alloc(10),
    matrix,
    Buffer.alloc(24),
    u32(audioBytes ? 3 : 2)
  )
  const data = box('dinf', box('dref', u32(0, 1), box('url ', u32(1))))
  function track(audio: boolean, table: Buffer) {
    const label = bytes(audio ? 'Sound' : 'Video')
    const tkhd = box(
      'tkhd',
      u32(7, 0, 0, audio ? 2 : 1, 0, duration),
      Buffer.alloc(12),
      u16(audio ? 256 : 0, 0),
      matrix,
      audio ? u32(0, 0) : u32(width * 65536, height * 65536)
    )
    const mdhd = box(
      'mdhd',
      u32(0, 0, 0, audio ? movieSampleRate : fps, audio ? duration : frames),
      u16(0, 0)
    )
    const handler = box(
      'hdlr',
      u32(0),
      bytes(audio ? 'mhlrsoun' : 'mhlrvide'),
      Buffer.alloc(12),
      Buffer.from([label.length]),
      label
    )
    const info = audio ? box('smhd', u32(0, 0)) : box('vmhd', u32(1), Buffer.alloc(8))
    return box('trak', tkhd, box('mdia', mdhd, handler, box('minf', info, data, table)))
  }
  const video = box(
    'rle ',
    Buffer.alloc(6),
    u16(1),
    Buffer.alloc(16),
    u16(width, height),
    u32(72 * 65536, 72 * 65536, 0),
    u16(1),
    Buffer.from([9]),
    bytes('Animation'),
    Buffer.alloc(22),
    u16(32, 65535)
  )
  const picture = track(false, sampleTable(video, frames, mediaStart + audioBytes, sizes))
  if (!audioBytes) return box('moov', header, picture)
  const pcm = box(
    'sowt',
    Buffer.alloc(6),
    u16(1),
    Buffer.alloc(8),
    u16(2, 16, 0, 0),
    u32(movieSampleRate * 65536)
  )
  return box('moov', header, picture, track(true, sampleTable(pcm, duration, mediaStart)))
}

export function validFormat(value: unknown): value is MovieFormat {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 4)
    return false
  const { width, height, fps, frames } = value as MovieFormat
  return (
    movieSizes.some(([w, h]) => width === w && height === h) &&
    movieRates.includes(fps) &&
    Number.isSafeInteger(frames) &&
    frames > 0 &&
    frames <= movieSeconds * fps
  )
}

export class AlphaMovie {
  private readonly sizes: number[] = []
  private total = 0
  private audioBytes = 0
  private constructor(
    private handle: FileHandle,
    private temp: string,
    private path: string,
    readonly format: MovieFormat
  ) {}
  static async create(path: string, format: MovieFormat) {
    if (!validFormat(format) || extname(path).toLowerCase() !== '.mov') throw Error('Invalid movie')
    const temp = join(dirname(path), '.lightmusic-' + randomUUID() + '.part')
    const handle = await open(temp, 'wx', 0o600)
    const movie = new AlphaMovie(handle, temp, path, format)
    try {
      await handle.writeFile(Buffer.concat([fileType, dataHeader(0)]))
      return movie
    } catch (error) {
      await movie.cancel()
      throw error
    }
  }
  async audio(source: AsyncIterable<Uint8Array>, signal: AbortSignal) {
    if (this.sizes.length || this.total) throw Error('Unexpected audio')
    const expected = this.format.frames * (movieSampleRate / this.format.fps) * 4
    for await (const chunk of source) {
      signal.throwIfAborted()
      const part = chunk.subarray(0, expected - this.total)
      await this.handle.writeFile(part)
      this.total += part.length
      if (this.total === expected) break
    }
    signal.throwIfAborted()
    // Allow a rounding difference at the very last video frame. Never pad a missing song.
    if (!this.total || this.total % 4 || expected - this.total > (movieSampleRate * 4) / 4)
      throw Error('short')
    if (this.total < expected) await this.handle.writeFile(Buffer.alloc(expected - this.total))
    this.audioBytes = this.total = expected
  }
  async append(index: number, data: Uint8Array, top?: number, repeat = 1) {
    if (
      index !== this.sizes.length ||
      !Number.isInteger(repeat) ||
      repeat < 1 ||
      repeat > this.format.fps ||
      index + repeat > this.format.frames
    )
      throw Error('Unexpected frame')
    const frame = rgbaFrame(data, this.format.width, this.format.height, top)
    // Static lyrics and interludes need one IPC copy and one RLE pass per second.
    // Limit consecutive writes to 4 MiB, even for unusual images.
    const batch = Math.min(repeat, Math.max(1, Math.floor(4194304 / frame.length)))
    const block = batch === 1 ? frame : Buffer.allocUnsafe(frame.length * batch).fill(frame)
    for (let n = repeat; n > 0; n -= batch)
      await this.handle.writeFile(block.subarray(0, Math.min(n, batch) * frame.length))
    this.total += frame.length * repeat
    for (let i = 0; i < repeat; i++) this.sizes.push(frame.length)
  }
  async finish(signal?: AbortSignal) {
    if (this.sizes.length !== this.format.frames) throw Error('Incomplete movie')
    signal?.throwIfAborted()
    await this.handle.writeFile(movieIndex(this.format, this.sizes, this.audioBytes))
    const result = await this.handle.write(dataHeader(this.total), 0, 16, fileType.length)
    if (result.bytesWritten !== 16) throw Error('Incomplete movie header')
    await this.handle.sync()
    await this.handle.close()
    signal?.throwIfAborted()
    await rename(this.temp, this.path)
  }
  async cancel() {
    await this.handle.close().catch(() => undefined)
    await unlink(this.temp).catch(() => undefined)
  }
}
