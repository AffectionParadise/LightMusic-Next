// Only provider adapters can bind a complete rendition to a verified URL.
// Never trust an arbitrary CDN header or a value imported from the library.
export const renditionChecksums = new WeakMap<Response, string>()

// Only a failed media GET may opt into a short decoder startup retry.
// Provider RPCs and downloads keep their own retry policies.
export class PlaybackHttpError extends Error {
  readonly retryable: boolean
  constructor(response: Response) {
    super('HTTP ' + response.status)
    this.retryable = [408, 500, 502, 503, 504].includes(response.status) && !response.headers.has('retry-after')
  }
}

export const strongTag = (tag: string | null) => !!tag && /^"[!#-~]{1,250}"$/.test(tag)

// Only use alternatives from the freshly authorised single-file response.
// Some mirrors ignore a range or replace the strong ETag. Keep the
// working stream until a mirror returns the same size and a usable version.
export async function downloadMirror(
  first: { url: string; response: Response },
  backups: string[],
  signal: AbortSignal,
  range: string | null,
  ifRange: string | undefined,
  open: (url: string, signal: AbortSignal) => Promise<Response>,
  fileChecksum?: string
) {
  const { response } = first
  const tag = response.headers.get('etag')
  if (!backups.length || response.headers.has('content-encoding')) return first
  // With a fresh provider checksum the checkpoint does not send If-Range.
  // A mirror may still serve the requested interval when the first CDN
  // ignores Range. The manager checks the saved checksum and the final file.
  const byFile = !!range && !ifRange && !!fileChecksum && /^[a-f0-9]{32}$/.test(fileChecksum)
  if (range) {
    if (
      (!byFile && !strongTag(ifRange || null)) ||
      (response.status !== 206 && response.status !== 200) ||
      (response.status === 206 && (byFile ? tag === null || strongTag(tag) : tag === ifRange))
    )
      return first
  } else if (response.status !== 200 || strongTag(tag)) return first
  const size = (r: Response) =>
    Number(
      r.status === 206 ? r.headers.get('content-range')?.split('/')[1] : r.headers.get('content-length')
    )
  const length = size(response)
  if (!Number.isSafeInteger(length) || length <= 0) return first
  for (const url of backups.slice(0, 2)) {
    const timer = new AbortController()
    const stop = setTimeout(() => timer.abort(), 1500)
    let other: Response | undefined
    try {
      other = await open(url, AbortSignal.any([signal, timer.signal]))
      const version = other.headers.get('etag')
      if (
        !timer.signal.aborted &&
        !signal.aborted &&
        other.status === (range ? 206 : 200) &&
        size(other) === length &&
        !other.headers.has('content-encoding') &&
        (strongTag(version) || (byFile && version === null)) &&
        (!range || byFile || version === ifRange) &&
        validMediaRange(other, range)
      ) {
        void response.body?.cancel().catch(() => {})
        return { url, response: other }
      }
    } catch (error) {
      if (error instanceof Error && /^HTTP (401|402|403|429|451)$/.test(error.message)) break
    } finally {
      clearTimeout(stop)
    }
    void other?.body?.cancel().catch(() => {})
    if (signal.aborted) break
  }
  if (signal.aborted) {
    void response.body?.cancel().catch(() => {})
    signal.throwIfAborted()
  }
  return first
}

// A 206 reply belongs to the particular seek that requested it. A full 200
// is also legal when a server does not support byte ranges.
export function validMediaRange(response: Response, range: string | null) {
  const span = response.headers.get('content-range')
  if (response.status === 200) return span === null
  if (response.status !== 206 || !range) return false
  const match = span?.match(/^bytes (\d+)-(\d+)\/(\d+|\*)$/i)
  const request = range.match(/^bytes=(\d*)-(\d*)$/i)
  if (!match || !request || (!request[1] && !request[2])) return false
  const start = Number(match[1]),
    end = Number(match[2])
  const size = match[3] === '*' ? undefined : Number(match[3])
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) return false
  if (size !== undefined && (!Number.isSafeInteger(size) || size <= end)) return false
  const length = response.headers.get('content-length')
  if (length !== null && (!/^\d+$/.test(length) || Number(length) !== end - start + 1)) return false
  if (!request[1]) {
    const tail = Number(request[2])
    return (
      Number.isSafeInteger(tail) &&
      size !== undefined &&
      start === Math.max(0, size - tail) &&
      end === size - 1
    )
  }
  const limit = request[2] ? Number(request[2]) : Number.MAX_SAFE_INTEGER
  return Number(request[1]) === start && Number.isSafeInteger(limit) && end <= limit
}
