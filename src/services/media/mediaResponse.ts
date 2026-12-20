// Only provider adapters can bind a complete rendition to a verified URL.
// Never trust an arbitrary CDN header or a value imported from the library.
export const renditionChecksums = new WeakMap<Response, string>()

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
