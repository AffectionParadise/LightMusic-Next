import { open, rename, unlink, type FileHandle } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, extname, join } from 'node:path'
import { lyricBand, type MovieFormat } from '../../shared/lyricMovie'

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
export function rgbaFrame(data: Uint8Array, width: number, height: number) {
  const rows = data.byteLength === width * height * 4 ? height : lyricBand(height)
  if (!(data instanceof Uint8Array) || data.byteLength !== width * rows * 4)
    throw Error('Invalid RGBA frame')
  const top = height - rows
  const stride = 2 + Math.ceil(width / 127) * 5
  const frame = Buffer.allocUnsafe(7 + stride * top + (width * 5 + 2) * rows)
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
  if (top) {
    frame[out++] = 1
    for (let left = width; left > 0; left -= 127) {
      const run = Math.min(127, left)
      frame[out++] = run === 1 ? 1 : 256 - run
      frame.writeUInt32BE(0, out)
      out += 4
    }
    frame[out++] = 255
    frame.fill(frame.subarray(6, out), out, 6 + top * stride)
    out = 6 + top * stride
  }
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
  frame[out++] = 0
  frame.writeUInt32BE(out, 0)
  return frame.subarray(0, out)
}

export function testAlphaEncoder() {
  const pixels = Uint8Array.of(0, 0, 0, 0, 10, 20, 30, 128)
  const sample = rgbaFrame(pixels, 2, 1)
  return sample.equals(Buffer.from([0, 0, 0, 18, 0, 0, 1, 2, 0, 0, 0, 0, 128, 10, 20, 30, 255, 0]))
}

// Each sample spans exactly one timeline tick and is a seek point.
function movieIndex(width: number, height: number, fps: number, sizes: number[]) {
  const count = sizes.length
  const clock = u32(0, 0, 0, fps, count)
  const header = box(
    'mvhd',
    clock,
    u32(65536),
    u16(256),
    Buffer.alloc(10),
    matrix,
    Buffer.alloc(24),
    u32(2)
  )
  const track = box(
    'tkhd',
    u32(7, 0, 0, 1, 0, count),
    Buffer.alloc(16),
    matrix,
    u32(width * 65536, height * 65536)
  )
  const media = box('mdhd', clock, u16(0, 0))
  const handler = box('hdlr', u32(0), bytes('mhlrvide'), Buffer.alloc(12), Buffer.from([5]), bytes('Video'))
  const video = box('vmhd', u32(1), Buffer.alloc(8))
  const data = box('dinf', box('dref', u32(0, 1), box('url ', u32(1))))
  const sample = box(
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
  const table = box(
    'stbl',
    box('stsd', u32(0, 1), sample),
    box('stts', u32(0, 1, count, 1)),
    box('stss', u32(0, count, ...sizes.map((_, i) => i + 1))),
    box('stsc', u32(0, 1, 1, count, 1)),
    box('stsz', u32(0, 0, count, ...sizes)),
    box('stco', u32(0, 1, fileType.length + 8))
  )
  return box(
    'moov',
    header,
    box('trak', track, box('mdia', media, handler, box('minf', video, data, table)))
  )
}

export function validFormat(value: unknown): value is MovieFormat {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 4) return false
  const { width, height, fps, frames } = value as MovieFormat
  return (
    ((width === 1280 && height === 720) || (width === 1920 && height === 1080)) &&
    (fps === 24 || fps === 30) &&
    Number.isInteger(frames) &&
    frames > 0 &&
    frames <= 30 * fps
  )
}

export class AlphaMovie {
  private readonly sizes: number[] = []
  private total = 0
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
      await handle.writeFile(Buffer.concat([fileType, box('mdat')]))
      return movie
    } catch (error) {
      await movie.cancel()
      throw error
    }
  }
  async append(index: number, data: Uint8Array) {
    if (index !== this.sizes.length || index >= this.format.frames) throw Error('Unexpected frame')
    const frame = rgbaFrame(data, this.format.width, this.format.height)
    this.total += frame.length
    if (this.total > 512 * 1024 * 1024) throw Error('Movie too large')
    await this.handle.writeFile(frame)
    this.sizes.push(frame.length)
  }
  async finish() {
    const { width, height, fps, frames } = this.format
    if (this.sizes.length !== frames) throw Error('Incomplete movie')
    await this.handle.writeFile(movieIndex(width, height, fps, this.sizes))
    const result = await this.handle.write(u32(this.total + 8), 0, 4, fileType.length)
    if (result.bytesWritten !== 4) throw Error('Incomplete movie header')
    await this.handle.sync()
    await this.handle.close()
    await rename(this.temp, this.path)
  }
  async cancel() {
    await this.handle.close().catch(() => undefined)
    await unlink(this.temp).catch(() => undefined)
  }
}
