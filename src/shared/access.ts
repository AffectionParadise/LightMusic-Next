import type { Local } from './model'
// Catalogue restrictions remain the default for downloads and unattended requests. The last digit in
// Kuwo's mask is the 128 kbps tier. A paid higher tier alone is playable.
export function playbackRestricted(t: Local) {
  const r = t.remote
  if (t.restricted) return true
  switch (t.source) {
    case 'KW': {
      const mask = String(r?.payPlay || '0000')
      return !!Number(mask) && !/^[01]{3}0$/.test(mask)
    }
    case 'QQ':
      return !!Number(r?.payPlay)
    case 'QS':
      return r?.onlyVipPlay === true || Number(r?.onlyVipPlay) > 0
    case 'QI':
    case 'YY':
      return Number(r?.isVip) > 0
    case 'XM':
      return !!Number(r?.isPaid)
    case 'ME':
      return !!Number(r?.payType) || !!Number(r?.needPay)
    default:
      return false
  }
}

// A catalogue playback ID alone never authorizes sharing it for a download.
export function explicitDownload(meta: Record<string, unknown>) {
  const flags = [
    meta.canDownload,
    meta.allowDownload,
    meta.can_download,
    meta.download,
    meta.isDownload
  ].filter((value) => value != null)
  return !Number(meta.payDown) && flags.length > 0 && flags.every((v) => v === true || v === 1 || v === '1')
}

export function hasPlaybackBlock(info: Record<string, unknown>) {
  return [
    info.onlyVipPlay,
    info.isVip,
    info.isPay,
    info.isTrial,
    info.isPreview,
    info.is_trial,
    info.is_preview,
    info.needPay,
    info.isEncrypted,
    info.isDrm
  ].some((flag) => flag === true || flag === 'true' || Number(flag) > 0)
}

// QQ and Kuwo catalogue flags can be stale or cover a different rendition.
// Only a playback request for an identifiable audio track can verify availability.
// Automatic playback verifies exact matches only. Downloads and LX keep the stricter gate.
export function canVerifyPlayback(t: Local) {
  const r = t.remote
  if (!r || !r.payPlay || t.path || t.video || t.restricted || r.suggestion) return false
  const id = String(r.id || '')
  const candidate =
    (t.source === 'QQ' && Number(r.payPlay) === 1 && /^[a-zA-Z0-9]{1,64}$/.test(id)) ||
    (t.source === 'KW' && /^[01]{0,3}1$/.test(String(r.payPlay)) && /^[1-9]\d{0,21}$/.test(id))
  return (
    candidate &&
    !(
      Number(r.fee) ||
      Number(r.privilege) ||
      Number(r.payType) ||
      Number(r.is_pay) ||
      r.freeTrialInfo ||
      r.trialInfo ||
      hasPlaybackBlock(r)
    )
  )
}
