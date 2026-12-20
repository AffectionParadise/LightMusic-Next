import { completeMiguTrack } from './songs'
import { offFlag } from '../../../shared/access'
import { allowed, checkAccess, checkLength, validatedUrl, type Purpose } from '../../media/mediaPolicy'
import { miguInfo } from '../../catalogue/miguInfo'
import { type PlaybackRequest } from '../contract'
import { type Local } from '../../../shared/model'
import { json, obj, responseBytes } from '../../media/remote'

async function migu(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  enhanced: boolean,
  confirmRecording?: PlaybackRequest['confirmRecording']
) {
  const t = await miguInfo(id, signal)
  const clear = (v: unknown) =>
    v == null || v === '' || offFlag(v) || (typeof v === 'string' && /^0+$/.test(v))
  // Resource metadata identifies the track. Availability is determined by the
  // actual listen response for the requested rendition.
  allowed(clear(t.needEncrypt) && clear(t.auditionsType) && /^\d+$/.test(String(t.contentId)))
  if (t.copyrightId != null && String(t.copyrightId) !== id) {
    allowed((t.songId === id || t.contentId === id) && /^[a-z0-9_-]{1,120}$/i.test(String(t.copyrightId)))
    id = String(t.copyrightId)
  }
  completeMiguTrack(song, t)
  const rate = enhanced ? 'ZQ' : quality >= 999000 ? 'SQ' : quality >= 192000 ? 'HQ' : 'PQ'
  async function listen(rate: string) {
    // The public PC listen endpoint requires a channel even for anonymous requests.
    const response = await fetch(
      'https://app.c.nf.migu.cn/MIGUM3.0/strategy/pc/listen/v1.0?scene=&netType=01&resourceType=2&copyrightId=' +
        id +
        '&contentId=' +
        t.contentId +
        '&toneFlag=' +
        rate,
      {
        signal,
        redirect: 'manual',
        headers: {
          channel: '0146832',
          language: 'Chinese',
          aversionid: '',
          token: '',
          ua: 'Android_migu',
          mode: 'android',
          os: 'Android 10'
        }
      }
    )
    return obj(json((await responseBytes(response)).toString('utf8')))
  }
  let r = await listen(rate)
  // HQ can return a successful envelope with no song at all. Try the same
  // copyright ID at PQ, never a different song or a preview.
  const first = obj(r.data)
  if (
    rate !== 'PQ' &&
    String(r.code) === '000000' &&
    !first.url &&
    !first.song &&
    clear(first.audition) &&
    clear(first.isTrial) &&
    clear(first.freeListenType) &&
    clear(first.needEncrypt)
  ) {
    checkAccess(r, purpose)
    checkAccess(first, purpose)
    signal.throwIfAborted()
    r = await listen('PQ')
  }
  const data = obj(r.data),
    info = obj(data.song)
  checkAccess(data, purpose)
  checkAccess(info, purpose)
  checkAccess(r, purpose)
  allowed(
    String(r.code) === '000000' &&
      clear(data.needEncrypt) &&
      clear(info.needEncrypt) &&
      clear(data.audition) &&
      clear(data.isTrial) &&
      !Number(data.freeListenType || 0) &&
      !Number(info.vipType || 0)
  )
  const sameId = String(info.copyrightId) === id
  if (purpose === 'download' || info.copyrightId != null) allowed(sameId)
  const duration = Number(info.duration)
  checkLength(song, duration)
  const url = validatedUrl(data.url)
  if (Number.isFinite(duration) && duration > 0) {
    const sameLength = !song.duration || Math.abs(song.duration - duration) <= 3
    if (purpose === 'download') allowed(sameLength)
    if (sameId && sameLength) confirmRecording?.(duration, r, data, info)
  }
  return url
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
  return migu(song, id, signal, quality, purpose, enhanced, confirmRecording)
}
