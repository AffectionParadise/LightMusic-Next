import { offFlag, onFlag } from '../../../shared/access'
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
  const verify =
    !!confirmRecording &&
    String(t.copyrightId) === id &&
    clear(t.needEncrypt) &&
    clear(t.vipDownload) &&
    clear(t.vipType) &&
    clear(t.auditionsType) &&
    offFlag(t.isDownload)
  checkAccess(verify ? { ...t, isDownload: undefined } : t, purpose)
  allowed(
    (purpose === 'play' || clear(t.vipType)) && clear(t.auditionsType) && /^\d+$/.test(String(t.contentId))
  )
  if (t.copyrightId != null) allowed(String(t.copyrightId) === id)
  if (purpose === 'download' && !verify) {
    const permission = [t.canDownload, t.isDownload, t.can_download, t.allowDownload].filter(
      (v) => v != null
    )
    allowed(
      permission.length > 0 && permission.every(onFlag) && !Number(t.vipDownload) && !Number(t.needEncrypt)
    )
  }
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
    checkAccess(first, purpose)
    signal.throwIfAborted()
    r = await listen('PQ')
  }
  const data = obj(r.data),
    info = obj(data.song)
  checkAccess(data, purpose)
  checkAccess(info, purpose)
  if (!clear(t.vipType))
    allowed(
      String(info.copyrightId) === id &&
        Number(info.duration) > 0 &&
        offFlag(data.freeListenType) &&
        song.duration > 0
    )
  allowed(
    String(r.code) === '000000' &&
      clear(data.audition) &&
      clear(data.isTrial) &&
      !Number(data.freeListenType || 0) &&
      !Number(info.vipType || 0)
  )
  if (info.copyrightId) allowed(String(info.copyrightId) === id)
  checkLength(song, info.duration)
  const url = validatedUrl(data.url)
  const duration = Number(info.duration)
  if (
    verify &&
    String(info.copyrightId) === id &&
    duration > 0 &&
    Number.isFinite(duration) &&
    (!song.duration || Math.abs(song.duration - duration) <= 3) &&
    clear(data.needEncrypt) &&
    clear(info.needEncrypt) &&
    clear(info.isTrial)
  ) {
    // A file-specific refusal must not invalidate a playable response.
    confirmRecording?.(duration, data, info)
  } else if (verify && purpose === 'download') allowed(false)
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
