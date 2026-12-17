import { validMediaRange } from '../../services/media/mediaResponse'
import { NotAvailable } from '../../services/media/mediaPolicy'
import { container } from '../../services/media/mediaInspection'
import { strongTag } from './transferCheckpoint'

// Some providers ignore aborts. Optional covers and lyrics must not stall the queue.
export async function optionalAsset<T>(
  control: AbortSignal,
  timeout: number,
  request: (signal: AbortSignal) => Promise<T>
) {
  if (control.aborted) return
  const signal = AbortSignal.any([control, AbortSignal.timeout(timeout)])
  return new Promise<T | undefined>((resolve) => {
    const finish = (result?: T) => {
      signal.removeEventListener('abort', stop)
      resolve(result)
    }
    const stop = () => finish()
    signal.addEventListener('abort', stop, { once: true })
    void request(signal).then(finish, stop)
  })
}

type Span = { end: number; total: number }

function spanOf(r: Response, offset: number): Span | undefined {
  if (!r.body || !Number.isSafeInteger(offset) || offset < 0) return
  const range = r.headers.get('content-range')
  const length = r.headers.get('content-length')
  const encoded = !/^(?:identity)?$/i.test(r.headers.get('content-encoding') || '')
  if (r.status === 200 && !offset && range === null) {
    // fetch decodes compressed responses. Their wire length is not the file size.
    if (encoded || length === null) return { end: 0, total: 0 }
    const size = Number(length)
    if (Number.isSafeInteger(size) && size > 0) return { end: size, total: size }
    return
  }
  if (encoded || !validMediaRange(r, 'bytes=' + offset + '-')) return
  const parts = range?.match(/^bytes \d+-(\d+)\/(\d+)$/i)
  if (!parts) return
  const end = Number(parts[1]) + 1
  const total = Number(parts[2])
  if (end < total && !strongTag(r.headers.get('etag'))) return
  return { end, total }
}

export async function downloadBody(
  first: Response,
  offset: number,
  video: boolean,
  next: (range: string) => Promise<Response>,
  signal: AbortSignal,
  progress: () => void
) {
  const initial = spanOf(first, offset)
  if (!initial) {
    await first.body?.cancel().catch(() => {})
    throw Error('incomplete')
  }
  const tag = first.headers.get('etag')
  const firstSpan = initial
  const { total } = firstSpan
  let mime = first.headers.get('content-type') || ''
  const extension = (header: Buffer = prefix) => {
    if (video) return '.mp4'
    if (header) {
      const detected = container(header, false)
      if (detected && !(detected === 'audio/mpeg' && /aac/i.test(mime))) mime = detected
    }
    if (/flac/i.test(mime)) return '.flac'
    if (/mp4|m4a/i.test(mime)) return '.m4a'
    if (/aac/i.test(mime)) return '.aac'
    if (/wav/i.test(mime)) return '.wav'
    if (/aiff/i.test(mime)) return '.aiff'
    if (/opus/i.test(mime) || (/ogg/i.test(mime) && header.toString('ascii', 28, 36) === 'OpusHead'))
      return '.opus'
    if (/ogg/i.test(mime)) return '.ogg'
    return '.mp3'
  }
  let prefix = Buffer.alloc(0)
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  const cancel = () => {
    void reader?.cancel().catch(() => {})
  }
  async function* chunks() {
    let received = offset
    let response = first
    let span = firstSpan
    for (let part = 0; ; part++) {
      reader = response.body!.getReader()
      try {
        signal.throwIfAborted()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          if (!value.length) continue
          progress()
          received += value.length
          if (span.end && received > span.end) throw Error('incomplete')
          if (!offset && prefix.length < 128) {
            prefix = Buffer.concat([prefix, value.subarray(0, 128 - prefix.length)])
            if (/^[\s\uFEFF]*(?:[<{\[]|#EXTM3U)/i.test(prefix.toString('utf8'))) throw new NotAvailable()
          }
          yield value
        }
      } finally {
        await reader.cancel().catch(() => {})
        reader = undefined
      }
      signal.throwIfAborted()
      if (span.end && received !== span.end) throw Error('incomplete')
      if (!total || received === total) return
      // A capped CDN reply may need several contiguous ranges. Never mix entities,
      // accept an unknown total or spin on a server returning tiny slices.
      if (part >= 511) throw Error('incomplete')
      response = await next('bytes=' + received + '-')
      const more = spanOf(response, received)
      if (!more || more.total !== total || response.headers.get('etag') !== tag) {
        await response.body?.cancel().catch(() => {})
        throw Error('incomplete')
      }
      span = more
    }
  }
  return { chunks, total, extension, cancel }
}
