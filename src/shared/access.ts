import type { Local } from './model'
// Catalogue restrictions remain the default for downloads and unattended requests. The last digit in
// Kuwo's mask is the 128 kbps tier. A paid higher tier alone is playable.
export const setFlag = (value: unknown) => value === 'true' || Number(value) > 0
export const offFlag = (v: unknown) => v === 0 || v === '0' || v === false || v === 'false'
export const onFlag = (v: unknown) => v === 1 || v === '1' || v === true || v === 'true'
export function deniesDownload(info: Record<string, unknown>) {
  return (
    [info.onlyVipDownload, info.payDown, info.pay_for_download, info.forbidDownload, info.noDownload].some(
      setFlag
    ) || [info.can_download, info.canDownload, info.allowDownload, info.isDownload].some(offFlag)
  )
}
// Kuwo returns four tier bits (highest to standard), not a single pay flag.
// A partial mask is meaningful only when the provider also enables downloads.
export function kuwoDownloadMask(t: Local) {
  const r = t.remote
  if (t.source !== 'KW' || t.video || !r || !onFlag(r.download)) return
  const mask = String(r.payDown ?? '')
  if (/^[01]{3}0$/.test(mask)) return mask
}
// The Qishui catalogue describes the app's download tiers. The web player
// returns a distinct set of files. Only its identified, non-VIP, non-trial
// renditions can be verified by the transfer manager.
export function canVerifySodaFile(t: Local) {
  const m = t.remote
  return !!(
    t.source === 'QS' &&
    m &&
    !t.video &&
    !t.path &&
    !t.restricted &&
    !m.suggestion &&
    /^[1-9]\d{0,23}$/.test(String(m.id)) &&
    t.duration > 0 &&
    Number.isFinite(t.duration) &&
    onFlag(m.onlyVipDownload) &&
    offFlag(m.onlyVipPlay) &&
    !hasPlaybackBlock(m) &&
    !deniesDownload({ ...m, onlyVipDownload: false })
  )
}
export function deniesTrackDownload(t: Local) {
  if (canVerifySodaFile(t)) return false
  const meta = t.remote || {}
  return deniesDownload(kuwoDownloadMask(t) ? { ...meta, payDown: 0 } : meta)
}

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
      return setFlag(r?.onlyVipPlay)
    case 'QI':
    case 'YY':
      return setFlag(r?.isVip)
    case 'XM':
      return setFlag(r?.isPaid)
    case 'ME':
      return setFlag(r?.payType) || setFlag(r?.needPay)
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
  return !deniesDownload(meta) && flags.length > 0 && flags.every(onFlag)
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
    info.isDrm,
    info.previewOnly,
    info.trial
  ].some(setFlag)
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

// Only the original provider may re-evaluate its own catalogue hint. This is
// never a grant to play. The current response must confirm the whole item.
export function catalogueHint(t: Local) {
  if (!t.remote || t.path || t.restricted || !playbackRestricted(t) || t.remote.suggestion) return
  const id = String(t.remote.id || '')
  if (t.source === 'QI' && /^[a-zA-Z0-9_-]{1,120}$/.test(id)) return 'isVip'
  if (!/^[1-9]\d{0,23}$/.test(id)) return
  if (t.video) return t.source === 'YY' ? 'isVip' : undefined
  if (t.source === 'QS') return 'onlyVipPlay'
  if (t.source === 'XM') return 'isPaid'
  if (t.source === 'ME') return 'needPay'
}
