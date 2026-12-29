import {
  allowed,
  checkLength,
  mirrors,
  checkAudioAccess,
  hasTrialMarker,
  checkVideoAccess,
  videoRendition,
  NotAvailable,
  EmptyMediaLink,
  type Purpose
} from '../../media/mediaPolicy'
import { qqDetail, qqNumber } from '../../catalogue/qqTracks'
import { type PlaybackRequest } from '../contract'
import { type Local } from '../../../shared/model'
import { obj, mediaRows, mediaItem } from '../../media/remote'
import { audioRequests, type MediaQuality } from '../../../shared/quality'
import { explicitDownload } from '../../../shared/access'
import { qqVideo, qqVkey, qqMediaId, qqFile } from '../../media/mediaRequests'

async function tencent(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  backups: string[],
  requested: MediaQuality,
  confirmRecording?: PlaybackRequest['confirmRecording'],
  attempted?: PlaybackRequest['attempted']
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
      // 部分响应仅授权单个版本，任一层拒绝均优先。
      if (purpose === 'download' && !explicitDownload(mv, t)) throw new NotAvailable('video-download')
      const urls = [t.freeflow_url, t.url].flatMap((list) =>
        Array.isArray(list) ? [...list].reverse() : typeof list === 'string' ? [list] : []
      )
      return mirrors('QQ', urls, backups, true)
    })
  }
  if (purpose === 'download') allowed(!song.remote?.suggestion)
  if (qqNumber(id) && !song.remote?.mediaMid) {
    const { track } = await qqDetail(id, signal, song.remote?.songId)
    allowed(String(track.id) === id && typeof track.mid === 'string' && /^[a-z0-9]{1,64}$/i.test(track.mid))
    id = track.mid
    song = { ...song, remote: { ...song.remote, id, mediaMid: obj(track.file).media_mid } }
  }
  const embedded = String(song.remote?.mediaMid || '')
  const mid = /^[A-Za-z0-9]{1,64}$/.test(embedded)
    ? embedded
    : await qqMediaId(id, signal, song.remote?.songId)
  // 来源默认可能是低码率 AAC，仅在成功但无地址时检查中间档，明确拒绝时停止。
  const levels = audioRequests('QQ', requested)
  for (const level of [...levels, undefined]) {
    if (level !== undefined && attempted?.has(level)) continue
    signal.throwIfAborted()
    if (level !== undefined) attempted?.add(level)
    const name = level === undefined ? '' : qqFile(mid, level)
    const r = await qqVkey(id, name, signal, purpose)
    if (Array.isArray(r.midurlinfo) && !r.midurlinfo.length) {
      checkAudioAccess(purpose, r)
      throw new NotAvailable(purpose === 'download' ? 'audio-download' : 'unavailable')
    }
    const item = mediaItem(r.midurlinfo, id, 'songmid')
    allowed(item && !Number(item.errtype))
    checkAudioAccess(purpose, r, item)
    allowed(!Number(item.is_trial) && !Number(item.is_pay))
    allowed(
      !hasTrialMarker(item.freeTrialInfo) &&
        !hasTrialMarker(item.trialInfo) &&
        (!item.songmid || item.songmid === id)
    )
    // RPC 成功仍可能包含针对该录音的拒绝。
    if (Number(item.result) === 104003) throw new NotAvailable('qq-address')
    // 设备限制和明确失败不能当作缺少版本。
    allowed(item.result === undefined || item.result === 0 || item.result === '0')
    if (purpose === 'download' && !explicitDownload(item)) throw new NotAvailable('audio-download')
    if (!item.purl) continue
    checkLength(song, item.duration)
    allowed(!/(?:^|\/)L(?:400|500)/i.test(String(item.purl)))
    const urls = [r.sip]
      .flat()
      .map((host) =>
        typeof host === 'string'
          ? URL.parse(String(item.purl), host.replace(/^http:/, 'https:'))?.href
          : undefined
      )
    if (purpose === 'play' && item.songmid === id)
      confirmRecording?.(Number(item.duration || song.duration), r, item)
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
  confirmRecording,
  attempted
}: PlaybackRequest) {
  return tencent(song, id, signal, quality, purpose, backups, requested, confirmRecording, attempted)
}
