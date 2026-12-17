import {
  checkAccess,
  checkMediaPath,
  fullAccess,
  hasTrialMarker,
  mediaHost,
  NotAvailable
} from './mediaPolicy'
import { obj } from './remote'
import type { AudioList } from './meAudio'

type Row = Record<string, unknown>
function requireField(valid: unknown): asserts valid {
  if (!valid) throw new NotAvailable('playlist')
}

export function checkDashAccess(info: Row) {
  checkAccess(info, 'play')
  fullAccess(info, 'play')
  if (
    [
      info.pay_type,
      info.need_pay,
      info.is_paid,
      info.is_pay,
      info.is_free_part,
      info.episode_vip,
      info.vip,
      info.is_preview,
      info.is_trial,
      info.freeTrialInfo,
      info.trialInfo
    ].some(hasTrialMarker)
  )
    throw new NotAvailable('programme-access')
  if (
    [
      info.bilidrm_uri,
      info.is_encrypted,
      info.is_drm,
      info.drm,
      info.drm_info,
      info.key_id,
      info.pssh,
      info.encryption,
      info.content_protection
    ].some(hasTrialMarker)
  )
    throw new NotAvailable('protected')
}

// Only a single, complete, clear AAC representation from the same sound response.
// Never interpret a license reference as a media address.
export function dashHeader(audio: Row) {
  checkDashAccess(audio)
  requireField(audio.mime_type === 'audio/mp4' && audio.codecs === 'mp4a.40.2')
  requireField(typeof audio.base_url === 'string' && audio.base_url.length <= 4096)
  const url = URL.parse(audio.base_url)
  requireField(
    url &&
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      (mediaHost('ME', url) || /\.(?:bilivideo\.com|maoercdn\.com)$/.test(url.hostname)) &&
      /\.(?:m4s|m4a|mp4)$/i.test(url.pathname)
  )
  checkMediaPath(url)
  const base = obj(audio.segment_base)
  const init = /^0-(\d{1,7})$/.exec(String(base.initialization))
  const index = /^(\d{1,7})-(\d{1,7})$/.exec(String(base.index_range))
  requireField(init && index)
  const start = Number(index[1]),
    end = Number(index[2]),
    size = Number(audio.size)
  requireField(
    Number(init[1]) + 1 === start &&
      start >= 16 &&
      end >= start + 31 &&
      end < 1024 * 1024 &&
      Number.isSafeInteger(size) &&
      size > end + 1
  )
  return { url: url.href, start, end, size }
}

// ISO BMFF SegmentBase: first_offset is relative to the end of sidx. Reuse the
// existing opaque, range-checked fMP4 playback path; no media data is rewritten.
export function dashList(header: ReturnType<typeof dashHeader>, bytes: Buffer, seconds: number): AudioList {
  const { url, start, end, size } = header
  const index = bytes.subarray(start)
  const init = bytes.subarray(0, start)
  requireField(
    bytes.length === end + 1 &&
      init.includes('mp4a') &&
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
    // High-bit sizes denote nested indexes, which are not audio fragments.
    requireField(
      length > 0 &&
        length <= 16 * 1024 * 1024 &&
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
