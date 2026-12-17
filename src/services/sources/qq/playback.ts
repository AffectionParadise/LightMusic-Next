import {
  allowed,
  checkLength,
  mirrors,
  checkAccess,
  hasTrialMarker,
  checkVideoAccess,
  videoRendition,
  NotAvailable,
  EmptyMediaLink,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { type Local } from '../../../shared/model'
import { obj, mediaRows, mediaItem } from '../../media/remote'
import { canVerifyPlayback, playbackRestricted } from '../../../shared/access'
import { type MediaQuality } from '../../../shared/quality'
import { qqVideo, qqVkey, qqMediaId, qqFile } from '../../media/mediaRequests'

async function tencent(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  backups: string[],
  requested: MediaQuality,
  confirmRecording?: PlaybackRequest['confirmRecording']
) {
  if (song.video) {
    const data = await qqVideo(id, signal)
    const mv = obj(data[id])
    checkVideoAccess(mv, purpose)
    allowed(mv.vid == null || mv.vid === id)
    const max = quality >= 1440 ? 50 : quality >= 1080 ? 40 : quality >= 720 ? 30 : quality >= 480 ? 20 : 10
    const rows = mediaRows(mv.mp4)
    if (
      !rows.some((row) =>
        [row.freeflow_url, row.url].flat().some((url) => typeof url === 'string' && url.trim())
      )
    )
      throw new NotAvailable('video-address')
    const choices = rows
      .filter((t) => Number(t.filetype) <= max && (t.code == null || Number(t.code) === 0))
      .sort((a, b) => Number(b.filetype) - Number(a.filetype))
    return videoRendition(choices, purpose, (t) => {
      const urls = [t.freeflow_url, t.url].flatMap((list) =>
        Array.isArray(list) ? [...list].reverse() : typeof list === 'string' ? [list] : []
      )
      return mirrors('QQ', urls, backups, true)
    })
  }
  const verify = purpose === 'play' && canVerifyPlayback(song)
  allowed(verify || !playbackRestricted(song))
  if (purpose === 'download') allowed(!Number(song.remote?.payDown) && !song.remote?.suggestion)
  const embedded = String(song.remote?.mediaMid || '')
  const mid = /^[A-Za-z0-9]{1,64}$/.test(embedded) ? embedded : await qqMediaId(id, signal)
  // The provider default may be a low-rate AAC. Check intermediate tiers
  // only after a successful response with no address, never after a denial.
  const files = new Set([qqFile(mid, requested)])
  if (quality >= 999000) {
    if (typeof requested === 'string') files.add(qqFile(mid, 999000))
    files.add(qqFile(mid, 320000))
  }
  files.add('')
  for (const name of files) {
    const r = await qqVkey(id, name, signal)
    const item = mediaItem(r.midurlinfo, id, 'songmid')
    allowed(item && !Number(item.errtype) && !Number(item.is_trial) && !Number(item.is_pay))
    checkAccess(item, purpose)
    allowed(
      !hasTrialMarker(item.freeTrialInfo) &&
        !hasTrialMarker(item.trialInfo) &&
        (!item.songmid || item.songmid === id)
    )
    if (!item.purl) continue
    if (verify) checkLength(song, item.duration)
    allowed(!/(?:^|\/)L(?:400|500)/i.test(String(item.purl)))
    const urls = [r.sip]
      .flat()
      .map((host) =>
        typeof host === 'string'
          ? URL.parse(String(item.purl), host.replace(/^http:/, 'https:'))?.href
          : undefined
      )
    if (purpose === 'play' && item.songmid === id && !verify && !Number(song.remote?.payDown))
      confirmRecording?.(Number(item.duration || song.duration), item)
    return mirrors('QQ', urls, backups)
  }
  throw new EmptyMediaLink()
}

export async function media({
  song,
  id,
  purpose,
  quality,
  requested,
  signal,
  backups,
  confirmRecording
}: PlaybackRequest) {
  return tencent(song, id, signal, quality, purpose, backups, requested, confirmRecording)
}
