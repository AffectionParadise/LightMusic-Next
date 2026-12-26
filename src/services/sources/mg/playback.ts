import { miguChannel, miguVideoUrl } from './video'
import { completeMiguTrack } from './songs'
import { explicitDownload, offFlag } from '../../../shared/access'
import {
  allowed,
  checkAudioAccess,
  checkAudioAddress,
  checkLength,
  validatedUrl,
  NotAvailable,
  type Purpose
} from '../../media/mediaPolicy'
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
  // A membership-only preview cannot supply a full recording at any quality.
  if (String(t.auditionsType) === '04' && Number(t.vipType) === 1) throw new NotAvailable('migu-member')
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
        headers: miguChannel
      }
    )
    return obj(json((await responseBytes(response)).toString('utf8')))
  }
  function checkListen(reply: Record<string, unknown>) {
    const data = obj(reply.data)
    const levels = [reply, data, obj(data.song)]
    for (const level of levels) {
      if (String(level.cannotCode) === '440013') throw new NotAvailable('migu-member')
      allowed(
        clear(level.needEncrypt) &&
          clear(level.isTrial) &&
          clear(level.audition) &&
          clear(level.auditionsType) &&
          clear(level.auditionsLength) &&
          clear(level.auditionsStartTime) &&
          clear(level.freeListenType)
      )
    }
    checkAudioAccess(purpose, ...levels)
  }
  let selected = rate
  let r = await listen(selected)
  checkListen(r)
  // HQ can return a successful envelope with no song at all. Try the same
  // copyright ID at PQ, never a different song or a preview.
  const first = obj(r.data)
  if (
    rate !== 'PQ' &&
    String(r.code) === '000000' &&
    clear(r.cannotCode) &&
    !first.url &&
    !first.song &&
    (clear(first.cannotCode) || ['440003', '440022'].includes(String(first.cannotCode)))
  ) {
    signal.throwIfAborted()
    selected = 'PQ'
    r = await listen(selected)
    checkListen(r)
  }
  const data = obj(r.data),
    info = obj(data.song)
  if (['440003', '440022'].includes(String(data.cannotCode))) throw new NotAvailable('migu-login')
  allowed(
    String(r.code) === '000000' &&
      clear(r.cannotCode) &&
      clear(data.cannotCode) &&
      clear(info.cannotCode) &&
      clear(info.vipType) &&
      (info.contentId == null || String(info.contentId) === String(t.contentId))
  )
  // Recheck the tier actually returned after HQ falls back to PQ.
  if (
    purpose === 'download' &&
    offFlag(t.isDownload) &&
    offFlag(obj(obj(t.codeRate)[selected]).isCodeRateDownload) &&
    !explicitDownload(r, data, info)
  )
    throw new NotAvailable('audio-download')
  const sameId = String(info.copyrightId) === id
  // PQ can also succeed without a song. Only an explicit empty data
  // object or a confirmed song can establish absence of this rendition.
  if (purpose === 'download' && r.data === data && !Object.keys(data).length && clear(t.vipType))
    throw new NotAvailable('audio-download')
  if (purpose === 'download' || info.copyrightId != null) allowed(sameId)
  const duration = Number(info.duration)
  checkLength(song, duration)
  if (Number.isFinite(duration) && duration > 0) {
    const sameLength = !song.duration || Math.abs(song.duration - duration) <= 3
    if (purpose === 'download') allowed(sameLength)
    checkAudioAddress(purpose, data.url)
    if (sameId && sameLength) confirmRecording?.(duration, r, data, info)
  }
  return validatedUrl(data.url)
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
  if (song.video) return miguVideoUrl(song, quality, purpose, signal)
  return migu(song, id, signal, quality, purpose, enhanced, confirmRecording)
}
