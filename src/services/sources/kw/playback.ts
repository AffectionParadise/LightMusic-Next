import {
  allowed,
  checkLength,
  checkAccess,
  checkVideoAccess,
  NotAvailable,
  EmptyMediaLink,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { type Local } from '../../../shared/model'
import { mediaItem, obj } from '../../media/remote'
import { canVerifyPlayback, playbackRestricted, kuwoDownloadMask, offFlag } from '../../../shared/access'
import { get } from '../../catalogue/catalogue'

async function kuwo(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  enhanced: boolean,
  confirmRecording?: PlaybackRequest['confirmRecording']
) {
  allowed(/^\d+$/.test(id))
  const verify = purpose === 'play' && canVerifyPlayback(song)
  // Old library entries may carry the recording's payPlay mask on the MV.
  allowed((song.video && purpose === 'play') || verify || !playbackRestricted(song))
  const downloads = kuwoDownloadMask(song)
  if (
    purpose === 'download' &&
    (offFlag(song.remote?.download) || (!downloads && Number(song.remote?.payDown)))
  )
    throw new NotAvailable('audio-download')
  if (song.video) {
    const r = await get(
      'https://wapi.kuwo.cn/api/v1/www/music/playUrl?mid=' + id + '&type=mv&httpsStatus=1',
      signal
    )
    allowed(Number(r.code) === 200 && r.success !== false)
    const detail = mediaItem(r.data, id, 'mid')
    allowed(detail && typeof detail.url === 'string')
    checkVideoAccess(r, purpose)
    checkVideoAccess(detail, purpose)
    return validatedUrl(detail.url)
  }
  // The catalogue mask is not a per-request decision. Ask the provider for the
  // preferred rendition and validate its response, including silent downgrades.
  const mask = String(song.remote?.payPlay || '0000')
  const rates =
    quality >= 999000
      ? [...(enhanced ? ['4000kflac'] : []), '2000kflac', '320kmp3', '128kmp3']
      : quality >= 192000
        ? ['320kmp3', '128kmp3']
        : ['128kmp3']
  for (const rate of rates) {
    const tier = rate.startsWith('128') ? 3 : rate.startsWith('320') ? 2 : rate.startsWith('4000') ? 0 : 1
    const flagged = mask.length === 4 && mask[tier] === '1'
    if (purpose === 'download' && (flagged || downloads?.[tier] === '1')) continue
    const r = await get(
      'https://mobi.kuwo.cn/mobi.s?f=web&source=kwplayer_ar_5.0.0.0_B_jiakong_vh.apk&user=0&type=convert_url_with_sign&br=' +
        rate +
        '&rid=' +
        id,
      signal
    )
    const info = mediaItem(r.data, id, 'rid') ?? obj(r.data)
    allowed(!info.rid || String(info.rid).replace(/^MUSIC_/, '') === id)
    if (verify || flagged) {
      allowed(r.code == null || [0, 200].includes(Number(r.code)))
      checkAccess(r, purpose)
      allowed(!Number(info.is_pay) && !info.freeTrialInfo && !info.trialInfo)
      allowed(!info.url || !(song.duration > 0) || Number(info.duration) > 0)
    }
    checkAccess(info, purpose)
    if (!info.url) {
      allowed(
        (r.code == null || [0, 200].includes(Number(r.code))) &&
          !info.freeTrialInfo &&
          !info.trialInfo &&
          !Number(info.is_pay)
      )
      checkAccess(r, purpose)
      continue
    }
    if (String(info.url).includes('/n2/73/84/3759149332.mp3')) throw new NotAvailable()
    allowed(!Number(info.isPreview) && !Number(info.isTrial) && Number(info.bitrate || 128) >= 32)
    checkLength(song, info.duration)
    const url = validatedUrl(info.url)
    const seconds = Number(info.duration)
    if (
      String(info.rid).replace(/^MUSIC_/, '') === id &&
      seconds > 0 &&
      Number.isFinite(seconds) &&
      (!song.duration || Math.abs(seconds - song.duration) <= 3) &&
      !info.freeTrialInfo &&
      !info.trialInfo &&
      !Number(info.is_pay) &&
      !Number(info.isEncrypted) &&
      Number(r.code) === 200 &&
      !flagged &&
      !offFlag(song.remote?.download) &&
      !Number(song.remote?.payDown)
    ) {
      confirmRecording?.(seconds, r, info)
    }
    return url
  }
  throw new EmptyMediaLink()
}

export async function media({
  song,
  id,
  purpose,
  quality,
  signal,
  enhanced,
  confirmRecording
}: PlaybackRequest) {
  return kuwo(song, id, signal, quality, purpose, enhanced, confirmRecording)
}
