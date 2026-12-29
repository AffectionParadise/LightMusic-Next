import { readUser } from '../../integrations/accountReads'
import {
  allowed,
  checkLength,
  checkAudioAccess,
  checkVideoAccess,
  NotAvailable,
  EmptyMediaLink,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { audioRequests } from '../../../shared/quality'
import { type PlaybackRequest } from '../contract'
import { type Local } from '../../../shared/model'
import { mediaItem, obj } from '../../media/remote'
import { get } from '../../catalogue/catalogue'

async function kuwo(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  enhanced: boolean,
  confirmRecording?: PlaybackRequest['confirmRecording'],
  attempted?: PlaybackRequest['attempted']
) {
  allowed(/^\d+$/.test(id))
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
  for (const level of audioRequests('KW', enhanced ? 'hires' : quality)) {
    if (attempted?.has(level)) continue
    attempted?.add(level)
    signal.throwIfAborted()
    const rate = level === 'hires' ? '4000kflac' : level === 999000 ? '2000kflac'
      : level === 320000 ? '320kmp3' : '128kmp3'
    const r = await get(
      'https://mobi.kuwo.cn/mobi.s?f=web&source=kwplayer_ar_5.0.0.0_B_jiakong_vh.apk&user=' + readUser('KW') + '&type=convert_url_with_sign&br=' +
        rate +
        '&rid=' +
        id,
      signal
    )
    // 407 响应可能含无关公告而非音乐。
    if (
      Number(r.code) === 407 &&
      /海外|地区|区域|国外|境外|地域|region|country|overseas/i.test(String(r.msg || r.message || ''))
    )
      throw new NotAvailable('region')
    const info = mediaItem(r.data, id, 'rid') ?? obj(r.data)
    allowed(!info.rid || String(info.rid).replace(/^MUSIC_/, '') === id)
    allowed(r.code == null || [0, 200].includes(Number(r.code)))
    checkAudioAccess(purpose, r, info)
    allowed(!r.freeTrialInfo && !r.trialInfo && !Number(r.is_pay))
    allowed(!Number(info.is_pay) && !info.freeTrialInfo && !info.trialInfo)
    if (!info.url) continue
    // 酷我有时返回服务公告，不能当作歌曲。
    if (String(info.url).includes('/n2/73/84/3759149332.mp3'))
      throw new NotAvailable(purpose === 'download' ? 'audio-download' : 'unavailable')
    allowed(Number(info.bitrate || 128) >= 32)
    checkLength(song, info.duration)
    const url = validatedUrl(info.url)
    const seconds = Number(info.duration)
    if (
      String(info.rid).replace(/^MUSIC_/, '') === id &&
      seconds > 0 &&
      Number.isFinite(seconds) &&
      (!song.duration || Math.abs(seconds - song.duration) <= 3) &&
      Number(r.code) === 200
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
  confirmRecording,
  attempted
}: PlaybackRequest) {
  return kuwo(song, id, signal, quality, purpose, enhanced, confirmRecording, attempted)
}
