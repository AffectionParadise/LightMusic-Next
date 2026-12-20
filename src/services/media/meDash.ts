import {
  checkAccess,
  checkMediaPath,
  fullAccess,
  hasTrialMarker,
  mediaHost,
  NotAvailable
} from './mediaPolicy'
import { obj } from './remote'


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

export { segmentIndex as dashList } from './segmentIndex'
