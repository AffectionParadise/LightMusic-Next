import type { AudioList } from './meAudio'
import { NotAvailable } from './mediaPolicy'

function requireField(valid: unknown): asserts valid {
  if (!valid) throw new NotAvailable('playlist')
}

// ISO BMFF SegmentBase: first_offset is relative to the end of sidx. Reuse the
// existing opaque, range-checked fMP4 playback path; no media data is rewritten.
export function segmentIndex(
  header: { url: string; start: number; end: number; size: number },
  bytes: Buffer,
  seconds: number,
  codec: 'mp4a' | 'avc1' = 'mp4a'
): AudioList {
  const { url, start, end, size } = header
  const index = bytes.subarray(start)
  const init = bytes.subarray(0, start)
  requireField(
    bytes.length === end + 1 &&
      index.length >= 32 &&
      init.includes(codec) &&
      init.includes('moov') &&
      index.readUInt32BE(0) === index.length &&
      index.toString('ascii', 4, 8) === 'sidx'
  )
  const version = index[8],
    scale = index.readUInt32BE(16)
  requireField((version === 0 || version === 1) && scale > 0)
  const offset = version === 0 ? 32 : 40
  requireField(index.length >= offset)
  const count = index.readUInt16BE(offset - 2)
  requireField(count > 0 && count < 3000 && index.length === offset + count * 12)
  const skip = version === 0 ? index.readUInt32BE(24) : Number(index.readBigUInt64BE(28))
  let next = end + 1 + skip,
    duration = 0,
    target = 0
  requireField(Number.isSafeInteger(next) && next < size)
  const parts: AudioList['parts'] = [
    { url, kind: 'init', duration: 0, range: { start: 0, end: start - 1, total: size } }
  ]
  for (let i = offset; i < index.length; i += 12) {
    const length = index.readUInt32BE(i)
    const segment = index.readUInt32BE(i + 4) / scale
    // High-bit sizes denote nested indexes, which are not media fragments.
    requireField(
      length > 0 &&
        length <= (codec === 'avc1' ? 48 : 16) * 1024 * 1024 &&
        length <= size - next &&
        segment >= 0.001 &&
        segment < 10000
    )
    parts.push({
      url,
      kind: 'm4s',
      duration: segment,
      range: { start: next, end: next + length - 1, total: size }
    })
    next += length
    duration += segment
    target = Math.max(target, Math.ceil(segment))
  }
  requireField(
    Number.isFinite(seconds) && seconds > 0 && Math.abs(duration - seconds) <= Math.max(1, seconds * 0.02)
  )
  return { parts, sequence: 0, target }
}
