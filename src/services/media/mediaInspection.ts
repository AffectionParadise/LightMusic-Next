import { container } from './container'
import type { Local } from '../../shared/model'
import { validMediaRange } from './mediaResponse'
import { responseBytes } from './remote'
import { isHiRes } from '../../shared/quality'
import { checkLength, NotAvailable } from './mediaPolicy'
import type { EnhancedAudio } from '../sources/contract'

export { container } from './container'

export async function prefixDuration(data: Buffer, size: number, mimeType: string) {
  const { parseBuffer } = await import('music-metadata')
  const { format } = await parseBuffer(
    data,
    { size, mimeType },
    { skipPostHeaders: true, skipCovers: true }
  )
  // Without a frame count the parser may only report the prefix duration.
  // Use the full size instead, and only when the sample has a constant rate.
  if (
    format.container === 'MPEG' &&
    format.codecProfile === 'CBR' &&
    format.bitrate &&
    Number.isFinite(format.bitrate) &&
    format.bitrate > 0
  )
    return (size * 8) / format.bitrate
  else if (format.container === 'FLAC' && format.duration && Number.isFinite(format.duration))
    return format.duration
}
const formats: Record<string, string> = {
  'audio/flac': 'FLAC',
  'audio/x-flac': 'FLAC',
  'audio/mp4': 'M4A',
  'video/mp4': 'MP4',
  'audio/mpeg': 'MP3',
  'audio/mp3': 'MP3',
  'audio/aac': 'AAC',
  'audio/wav': 'WAV',
  'audio/aiff': 'AIFF',
  'audio/ogg': 'OGG'
}
function mediaSize(response: Response) {
  const h = response.headers
  return Number(response.status === 206 ? h.get('content-range')?.split('/')[1] : h.get('content-length'))
}
const tagBytes = new WeakMap<Response, number>()
const deliveredQuality = new WeakMap<Response, EnhancedAudio>()

// The response carries the actual container. Never label a preference as the delivered bitrate.
export function qualityLabel(t: Local, response: Response, completeBytes?: number, seconds = t.duration) {
  const type = response.headers.get('content-type')?.split(';')[0].toLowerCase() || ''
  const format = formats[type] || ''
  const size = (completeBytes ?? mediaSize(response)) - (tagBytes.get(response) || 0)
  const kbps = Math.round((size * 8) / seconds / 1000)
  return [
    format,
    deliveredQuality.get(response),
    !t.video && seconds > 0 && kbps > 0 && kbps < 30000 ? '≈' + kbps + ' kbps' : ''
  ]
    .filter(Boolean)
    .join(' · ')
}
// A range inside the file cannot be sniffed. Associate its verified header with
// the exact short-lived link, never with a song or its advertised quality.
type Delivery = { type: string; size: number; tag?: number; enhancement?: EnhancedAudio }
const confirmed = new WeakMap<object, Delivery>()
export function hasMediaPrefix(response: Response) {
  return response.status !== 206 || /^bytes 0-/i.test(response.headers.get('content-range') || '')
}
export function rememberDelivery(response: Response, link: object, declared?: EnhancedAudio) {
  const headers = response.headers
  const size = mediaSize(response)
  const type = headers.get('content-type')?.split(';')[0].toLowerCase() || ''
  if (!hasMediaPrefix(response)) {
    const known = confirmed.get(link)
    if (!known || !size || known.size !== size) return response
    if (known.type !== type) {
      const h = new Headers(headers)
      h.set('content-type', known.type)
      response = new Response(response.body, { status: response.status, headers: h })
    }
    if (known.tag) tagBytes.set(response, known.tag)
    if (known.enhancement) deliveredQuality.set(response, known.enhancement)
    return response
  }
  // Hi-Res is measured from STREAMINFO. A service's enhanced-level field
  // must never turn a downgraded MP3 into a lossless or spatial stream.
  if (
    (declared === 'Master' && type === 'audio/flac') ||
    (declared === 'Atmosphere' && (type === 'audio/flac' || type === 'audio/mp4'))
  )
    deliveredQuality.set(response, declared)
  confirmed.set(link, {
    size,
    type,
    tag: tagBytes.get(response),
    enhancement: deliveredQuality.get(response)
  })
  return response
}

type RangeReader = (range: string) => Promise<Response>
// Skip the ID3v2 tag (often a large cover) without fetching the whole file.
function id3Offset(start: Buffer) {
  if (start.length < 10 || start.toString('ascii', 0, 3) !== 'ID3' || start[3] < 2 || start[3] > 4) return 0
  let size = 0
  for (const byte of start.subarray(6, 10)) {
    if (byte > 127) return 0
    size = size * 128 + byte
  }
  return 10 + size + (start[3] === 4 && start[5] & 16 ? 10 : 0)
}

// Chromium can probe several MiB before opening an MP3 with an attached
// picture. Give only the playback decoder an unknown ID3 frame of identical
// length. Never edit the buffers shared with the cache or the analysis pass.
export function mp3PlaybackBody(response: Response, body: ReadableStream<Uint8Array>) {
  const size = tagBytes.get(response)
  const range = response.headers.get('content-range')
  if (!size || size < 64 * 1024 || size > 16 * 1024 * 1024 ||
      (range && !range.startsWith('bytes 0-')) || !/^audio\/mpeg\b/i.test(response.headers.get('content-type') || ''))
    return body

  // Bound startup buffering even for large or malformed tags. Only inspect
  // frame headers in the prefix, never search artwork or audio for a marker.
  const prefix = Buffer.alloc(64 * 1024)
  let filled = 0
  return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (filled < prefix.length) {
        const take = Math.min(chunk.length, prefix.length - filled)
        prefix.set(chunk.subarray(0, take), filled)
        filled += take
        if (filled < prefix.length) return
        hidePictureFrames(prefix, size)
        controller.enqueue(prefix)
        chunk = chunk.subarray(take)
      }
      if (chunk.length) controller.enqueue(chunk)
    },
    flush(controller) {
      if (filled < prefix.length && filled) controller.enqueue(prefix.subarray(0, filled))
    }
  }))
}

function hidePictureFrames(prefix: Buffer, size: number) {
  // Leave ID3v2.2, extended headers, unsynchronisation and footers alone.
  if (id3Offset(prefix) !== size || prefix[3] < 3 || prefix[4] || prefix[5]) return
  for (let pos = 10; pos + 10 <= prefix.length;) {
    const id = prefix.toString('latin1', pos, pos + 4)
    if (!/^[A-Z0-9]{4}$/.test(id)) return
    let length = prefix.readUInt32BE(pos + 4)
    if (prefix[3] === 4) {
      if (length & 0x80808080) return
      length = 0
      for (let i = pos + 4; i < pos + 8; i++) length = length * 128 + prefix[i]
    }
    if (!length || pos + 10 + length > size) return
    if (id === 'APIC' && !prefix.readUInt16BE(pos + 8)) prefix.write('XAPC', pos, 'ascii')
    pos += 10 + length
  }
}
async function frameDuration(
  start: Buffer,
  size: number,
  response: Response,
  bufferPrefix: (size: number) => Promise<Buffer>,
  read?: RangeReader
) {
  const offset = id3Offset(start)
  if (offset >= size || offset > 16 * 1024 * 1024) return
  const end = Math.min(size, offset + 16384)
  const limit = Number(response.headers.get('content-range')?.match(/^bytes 0-(\d+)/i)?.[1]) + 1
  let frames: Buffer
  // Waiting for a full embedded image here blocks delivery to the decoder,
  // so the renderer sees no progress even when the connection is healthy.
  if (read && offset > 0 && (limit < offset + 2048 || offset > 64 * 1024)) {
    const range = 'bytes=' + offset + '-' + (end - 1)
    const fragment = await read(range)
    if (fragment.status !== 206 || !validMediaRange(fragment, range) || mediaSize(fragment) !== size) {
      await fragment.body?.cancel()
      return
    }
    frames = await responseBytes(fragment, 16384)
  } else {
    if (offset > 512 * 1024) return
    frames = (await bufferPrefix(end)).subarray(offset)
  }
  return prefixDuration(frames, size - offset, 'audio/mpeg')
}
export async function detectMedia(
  response: Response,
  video: boolean,
  sniff: boolean,
  track?: Local,
  read?: RangeReader
) {
  if (!response.body) throw new NotAvailable()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  async function bufferPrefix(size: number) {
    while (bytes < size) {
      const r = await reader.read()
      if (r.done) break
      chunks.push(r.value)
      bytes += r.value.length
    }
    return Buffer.concat(chunks, Math.min(bytes, size))
  }
  try {
    // A short first read may already identify MP3. Hand it to the writer
    // promptly so the download can checkpoint even if the next read fails.
    const first = !sniff && !video && !track ? await bufferPrefix(3) : undefined
    const start = await bufferPrefix(first?.toString('ascii') === 'ID3' ? Math.min(12, bytes) : 12)
    const mime = container(start, video)
    // Some CDNs return a login document with a successful audio/video MIME.
    // Inspect the initial bytes before the player hands off its current track.
    if (!bytes || (sniff && !mime) || /^[\s\uFEFF]*(?:[<{\[]|#EXTM3U)/i.test(start.toString('utf8')))
      throw new NotAvailable()
    const headers = new Headers(response.headers)
    // CDN extensions and even audio/* MIME types can describe a different rendition.
    const original = headers.get('content-type') || ''
    if (!mime && /^audio\/(?:x-)?flac\b/i.test(original)) throw new NotAvailable()
    if (
      mime &&
      !(mime === 'audio/mpeg' && start.toString('ascii', 0, 3) === 'ID3' && /^audio\/aac\b/i.test(original))
    )
      headers.set('content-type', mime)
    // Read the packed sample rate and bit depth only for a FLAC STREAMINFO block.
    const streamInfo =
      mime === 'audio/flac' && start.length >= 8 && (start[4] & 127) === 0 && start.readUIntBE(5, 3) === 34
        ? await bufferPrefix(42)
        : undefined
    const size = mediaSize(response)
    if (mime === 'audio/flac') {
      if (!streamInfo || streamInfo.length < 42 || (size && size <= 42)) throw new NotAvailable()
      const rate = streamInfo.readUIntBE(18, 3) >>> 4
      const samples = streamInfo.readUIntBE(21, 5) % 2 ** 36
      if (!rate) throw new NotAvailable()
      if (track && samples) {
        const duration = samples / rate
        checkLength(track, duration)
        if (!track.duration) track.duration = duration
      }
    } else if (track && mime === 'audio/mpeg' && !track.duration && size > 0) {
      const length = await frameDuration(start, size, response, bufferPrefix, read).catch(() => undefined)
      if (length) track.duration = length
    }
    const result = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk)
        },
        async pull(controller) {
          const next = await reader.read()
          if (next.done) controller.close()
          else controller.enqueue(next.value)
        },
        cancel: (reason) => reader.cancel(reason)
      }),
      { status: response.status, headers }
    )
    if (mime === 'audio/mpeg' && size) {
      const tag = id3Offset(start)
      if (tag && tag < size) tagBytes.set(result, tag)
    }
    if (streamInfo && streamInfo.length >= 22) {
      const fields = streamInfo.readUInt32BE(18)
      if (isHiRes(((fields >>> 4) & 31) + 1, fields >>> 12)) deliveredQuality.set(result, 'Hi-Res')
    }
    return result
  } catch (e) {
    await reader.cancel()
    throw e
  }
}
