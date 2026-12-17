import {
  allowed,
  checkLength,
  checkAccess,
  checkVideoAccess,
  fullAccess,
  videoRendition,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { qiDirectory } from '../../catalogue/qiDirectory'
import { catalogueHint, offFlag, onFlag } from '../../../shared/access'
import { type Local } from '../../../shared/model'
import { obj, mediaRows, mediaItem } from '../../media/remote'

async function thousandMedia(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  confirmRecording?: PlaybackRequest['confirmRecording']
) {
  const r = song.video
    ? await qiDirectory('video/info', { assetCode: id }, signal)
    : await qiDirectory(
        'song/tracklink',
        {
          TSID: id,
          rate: quality >= 999000 ? '3000' : quality >= 192000 ? '320' : '128'
        },
        signal
      )
  const data = mediaItem(r.data, id, song.video ? 'assetCode' : 'TSID')
  allowed(data)
  const returned = song.video ? data.assetCode : data.TSID
  allowed(returned == null || String(returned) === id)
  fullAccess(data, 'play')
  if (song.video) checkVideoAccess(data, purpose)
  else checkAccess(data, purpose)
  allowed(data.isPaid == null || offFlag(data.isPaid))
  if (purpose === 'download' && !onFlag(data.canDownload)) {
    if (song.video) allowed(String(returned) === id && Number(data.duration) > 0)
    else allowed(offFlag(data.isVip) && offFlag(data.isPaid) && Number(data.duration) > 0)
  }
  if (catalogueHint(song)) allowed(offFlag(data.isVip))
  if (!song.video) {
    allowed(offFlag(data.isVip) && data.path && data.path !== obj(data.trail_audio_info).path)
    checkLength(song, data.duration)
    if (purpose === 'play' && String(returned) === id && (onFlag(data.canDownload) || offFlag(data.isPaid)))
      confirmRecording?.(Number(data.duration), data)
    return validatedUrl(data.path)
  }
  const sizes: Record<string, number> = { r2k: 1440, r1080: 1080, r720: 720, r480: 480, r360: 0 }
  const rates = mediaRows(data.allRate)
    .filter((t) => t.path && sizes[String(t.resolution)] <= quality)
    .sort((a, b) => sizes[String(b.resolution)] - sizes[String(a.resolution)])
  return videoRendition(rates, purpose, (entry) => validatedUrl(entry.path))
}

export async function media({ song, id, purpose, quality, signal, confirmRecording }: PlaybackRequest) {
  return thousandMedia(song, id, signal, quality, purpose, confirmRecording)
}
