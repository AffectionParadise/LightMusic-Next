import {
  allowed,
  checkAccess,
  checkLength,
  mirrors,
  mediaHost,
  NotAvailable,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { type Local } from '../../../shared/model'
import { offFlag } from '../../../shared/access'
import { field, obj, mediaRows } from '../../media/remote'
import { get } from '../../catalogue/catalogue'

async function sodaMedia(
  song: Local,
  id: string,
  quality: number,
  purpose: Purpose,
  signal: AbortSignal,
  backups: string[],
  confirmRecording?: PlaybackRequest['confirmRecording'],
  confirmChecksum?: PlaybackRequest['confirmChecksum']
) {
  allowed(!song.video && /^\d{1,24}$/.test(id))
  const data = await get(
    'https://beta-luna.douyin.com/luna/h5/seo_track?track_id=' + id + '&device_platform=web',
    signal
  )
  const track = obj(field(data, 'seo_track', 'track'))
  const clear = (value: unknown) => value == null || offFlag(value)
  allowed(String(track.id) === id && clear(track.is_trial))
  checkLength(song, Number(track.duration) / 1000)
  const levels = ['medium', 'higher', 'highest', 'lossless', 'hi_res']
  const max =
    quality > 999000 ? 4 : quality >= 999000 ? 3 : quality >= 320000 ? 2 : quality > 128000 ? 1 : 0
  // SEO labels can be stale. Use the renditions returned by the actual web player.
  const requested = levels.slice(0, max + 1).reverse()
  const player = URL.parse(String(field(data, 'track_player', 'url_player_info')))
  allowed(player && player.origin === 'https://vod-luna.douyin.com' && !player.username && !player.password)
  const result = await get(player.href, signal)
  const delivery = obj(field(result, 'Result', 'Data'))
  checkAccess(result, purpose)
  checkAccess(delivery, purpose)
  const choices = mediaRows(delivery.PlayInfoList)
  for (const level of requested) {
    for (const option of choices) {
      if (
        option.Quality !== level ||
        option.EncryptionMethod ||
        option.PlayAuth ||
        !clear(option.IsTrial) ||
        !(Number(option.Duration) > 0)
      )
        continue
      checkAccess(option, purpose)
      checkLength(song, option.Duration)
      checkLength({ ...song, duration: Number(track.duration) / 1000 }, option.Duration)
      const urls = [option.MainPlayUrl, option.BackupPlayUrl].flat().filter((v) => {
        const u = URL.parse(String(v))
        return u && mediaHost('QS', u)
      })
      if (urls.length) {
        const url = mirrors('QS', urls, backups)
        const seconds = Number(option.Duration)
        if (song.duration > 0) allowed(Math.abs(seconds - song.duration) <= 3)
        confirmRecording?.(seconds, result, delivery, option)
        confirmChecksum?.(option.FileHash)
        return url
      }
    }
  }
  throw new NotAvailable()
}

export async function media({
  song,
  id,
  purpose,
  quality,
  signal,
  enhanced,
  backups,
  confirmRecording,
  confirmChecksum
}: PlaybackRequest) {
  return sodaMedia(
    song,
    id,
    enhanced ? 1000000 : quality,
    purpose,
    signal,
    backups,
    confirmRecording,
    confirmChecksum
  )
}
