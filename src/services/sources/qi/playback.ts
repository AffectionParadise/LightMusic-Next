import {
  allowed,
  checkLength,
  checkAudioAccess,
  checkAudioAddress,
  EmptyMediaLink,
  checkVideoAccess,
  fullAccess,
  videoRendition,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { qiDirectory } from '../../catalogue/qiDirectory'
import { explicitDownload, videoCatalogueHint, offFlag, onFlag } from '../../../shared/access'
import { type Local } from '../../../shared/model'
import { obj, mediaRows, mediaItem } from '../../media/remote'

async function thousandMedia(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  confirmRecording?: PlaybackRequest['confirmRecording'],
  confirmChecksum?: PlaybackRequest['confirmChecksum']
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
  else checkAudioAccess(purpose, r, data)
  allowed(data.isPaid == null || offFlag(data.isPaid))
  if (purpose === 'download' && !onFlag(data.canDownload))
    allowed(String(returned) === id && Number(data.duration) > 0)
  if (videoCatalogueHint(song)) allowed(offFlag(data.isVip))
  if (!song.video) {
    checkLength(song, data.duration)
    const trial = obj(data.trail_audio_info).path
    if (String(returned) === id && !trial) {
      // 仅在成功响应确认同一首完整歌曲时把空地址作为缺档。试听和异常响应仍停止。
      if ((purpose === 'play' || explicitDownload(r, data)) && Number(r.errno) === 22000 && !data.trail_audio_info &&
          Number(data.duration) > 0 && (!song.duration || Math.abs(Number(data.duration) - song.duration) <= 3) &&
          (data.path == null || data.path === ''))
        throw new EmptyMediaLink()
      checkAudioAddress(purpose, data.path)
    }
    allowed(data.path && data.path !== trial)
    if (purpose === 'play' && String(returned) === id) confirmRecording?.(Number(data.duration), data)
    const url = validatedUrl(data.path)
    // filemd5 属于选定文件，不能取专辑、网址令牌或可选码率列表的值，仅绑定匹配的完整版本。
    if (
      purpose === 'download' &&
      returned === id &&
      Number(data.duration) > 0 &&
      Number.isSafeInteger(Number(data.size)) &&
      Number(data.size) > 0
    )
      confirmChecksum?.(data.filemd5)
    return url
  }
  checkLength(song, Number(data.duration) / 1000)
  const sizes: Record<string, number> = { r2k: 1440, r1080: 1080, r720: 720, r480: 480, r360: 0 }
  const rates = mediaRows(data.allRate)
    .filter((t) => t.path && sizes[String(t.resolution)] <= quality)
    .sort((a, b) => sizes[String(b.resolution)] - sizes[String(a.resolution)])
  return videoRendition(rates, purpose, (entry) => validatedUrl(entry.path))
}

export async function media({
  song,
  id,
  purpose,
  quality,
  signal,
  confirmRecording,
  confirmChecksum
}: PlaybackRequest) {
  return thousandMedia(song, id, signal, quality, purpose, confirmRecording, confirmChecksum)
}
