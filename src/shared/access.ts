import type { Local } from './model'
export const setFlag = (value: unknown) => value === 'true' || Number(value) > 0
export const offFlag = (v: unknown) => v === 0 || v === '0' || v === false || v === 'false'
export const onFlag = (v: unknown) => v === 1 || v === '1' || v === true || v === 'true'
// Chromium may estimate VBR duration from the first frames. Allow more
// drift than the provider's declared duration while rejecting short clips.
export function isPlaybackExcerpt(expected: number, decoded: number) {
  return Number.isFinite(expected) && expected > 0 && decoded > 0 && decoded < expected - Math.max(3, expected * 0.1)
}
export function deniesDownload(info: Record<string, unknown>) {
  return (
    [info.onlyVipDownload, info.payDown, info.pay_for_download, info.forbidDownload, info.noDownload].some(
      setFlag
    ) || [info.can_download, info.canDownload, info.allowDownload, info.isDownload].some(offFlag)
  )
}
// Older libraries may contain price, VIP and download flags from a search hit.
// These describe the catalogue entry, not the current media response.
export function playbackRestricted(t: Local) {
  if (t.restricted) return true
  const r = t.remote
  if (!r) return false
  if (t.video) return (t.source === 'QI' || t.source === 'YY') && setFlag(r.isVip)
  return hasPartialMedia(r) || !!r.freeTrialInfo || !!r.trialInfo || !!r.trial_url || !!r.playAuth
}

// Expose a display reason only when the provider supplied one. A generic
// restriction alone does not tell the listener to log in or promise a sample.
export function restrictionHint(t: Local) {
  const r = t.remote
  if (!r || !playbackRestricted(t)) return
  if (onFlag(r.needLogin) || onFlag(r.loginRequired)) return 'login'
}

export function deniesTrackDownload(t: Local) {
  return !!(
    t.noDownload ||
    playbackRestricted(t) ||
    (t.video && deniesDownload(t.remote || {})) ||
    (t.source === 'QQ' && t.remote?.suggestion) ||
    (t.source === 'XM' && t.remote?.publicFeed && t.remote.podcastAttachment !== true)
  )
}

export function explicitDownload(...records: Record<string, unknown>[]) {
  const flags = records
    .flatMap((meta) => [
      meta.canDownload,
      meta.allowDownload,
      meta.can_download,
      meta.download,
      meta.isDownload
    ])
    .filter((value) => value != null)
  return !records.some(deniesDownload) && flags.length > 0 && flags.every(onFlag)
}

export function hasPreviewFlag(info: Record<string, unknown>) {
  return [
    info.isTrial,
    info.isPreview,
    info.is_trial,
    info.is_preview,
    info.previewOnly,
    info.isFreePart,
    info.is_free_part,
    info.trial
  ].some(setFlag)
}

function hasPartialMedia(info: Record<string, unknown>) {
  return hasPreviewFlag(info) || setFlag(info.isEncrypted) || setFlag(info.isDrm)
}

// These checks apply to the actual provider response, never to song metadata.
export function hasPlaybackBlock(info: Record<string, unknown>) {
  return hasPartialMedia(info) || [info.onlyVipPlay, info.isVip, info.isPay, info.needPay].some(setFlag)
}

export function videoCatalogueHint(t: Local) {
  if (!t.video || !t.remote || t.path || t.restricted || !playbackRestricted(t) || t.remote.suggestion)
    return
  const id = String(t.remote.id || '')
  if (t.source === 'QI' && /^[a-zA-Z0-9_-]{1,120}$/.test(id)) return 'isVip'
  if (t.source === 'YY' && /^[1-9]\d{0,23}$/.test(id)) return 'isVip'
}
