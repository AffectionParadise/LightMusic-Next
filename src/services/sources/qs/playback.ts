import {
  allowed,
  checkLength,
  mirrors,
  mediaHost,
  NotAvailable,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { type Local } from '../../../shared/model'
import { canVerifySodaFile, offFlag } from '../../../shared/access'
import { field, obj, mediaRows } from '../../media/remote'
import { get } from '../../catalogue/catalogue'

async function sodaMedia(
  song: Local,
  id: string,
  quality: number,
  purpose: Purpose,
  signal: AbortSignal,
  backups: string[],
  confirmRecording?: PlaybackRequest['confirmRecording']
) {
  allowed(!song.video && /^\d{1,24}$/.test(id))
  const data = await get(
    'https://beta-luna.douyin.com/luna/h5/seo_track?track_id=' + id + '&device_platform=web',
    signal
  )
  const track = obj(field(data, 'seo_track', 'track')),
    labels = obj(track.label_info)
  const clear = (value: unknown) => value == null || offFlag(value)
  allowed(
    String(track.id) === id && [labels.only_vip_playable, labels.need_purchase, track.is_trial].every(clear)
  )
  const verifiedPlayer =
    !!confirmRecording &&
    canVerifySodaFile(song) &&
    offFlag(labels.only_vip_playable ?? false) &&
    Number(track.duration) > 0 &&
    Math.abs(Number(track.duration) / 1000 - song.duration) <= 3
  const download = purpose === 'download' && !verifiedPlayer
  allowed(!download || clear(labels.only_vip_download))
  const levels = ['medium', 'higher', 'highest', 'lossless', 'hi_res']
  const max =
    quality > 999000 ? 4 : quality >= 999000 ? 3 : quality >= 320000 ? 2 : quality > 128000 ? 1 : 0
  const permits = (level: string, kind: 'play' | 'download') => {
    const flags = obj(obj(labels.quality_map)[level])
    const rule = obj(flags[kind + '_detail'])
    const restricted = labels['quality_only_vip_can_' + kind]
    return (
      offFlag(rule.need_purchase) &&
      offFlag(rule.need_vip) &&
      (!Array.isArray(restricted) || !restricted.includes(level))
    )
  }
  const levelsAllowed = levels
    .slice(0, max + 1)
    .reverse()
    .filter((level) => permits(level, 'play') && (!download || permits(level, 'download')))
  allowed(levelsAllowed.length)
  const player = URL.parse(String(field(data, 'track_player', 'url_player_info')))
  allowed(player && player.origin === 'https://vod-luna.douyin.com' && !player.username && !player.password)
  const result = await get(player.href, signal)
  const choices = mediaRows(field(result, 'Result', 'Data', 'PlayInfoList'))
  for (const level of levelsAllowed) {
    for (const option of choices) {
      if (
        option.Quality !== level ||
        option.EncryptionMethod ||
        option.PlayAuth ||
        !clear(option.IsTrial) ||
        !(Number(option.Duration) > 0)
      )
        continue
      checkLength(song, option.Duration)
      checkLength({ ...song, duration: Number(track.duration) / 1000 }, option.Duration)
      const urls = [option.MainPlayUrl, option.BackupPlayUrl].flat().filter((v) => {
        const u = URL.parse(String(v))
        return u && mediaHost('QS', u)
      })
      if (urls.length) {
        const url = mirrors('QS', urls, backups)
        if (
          Math.abs(Number(option.Duration) - song.duration) <= 3 &&
          (verifiedPlayer || (clear(labels.only_vip_download) && permits(level, 'download')))
        )
          confirmRecording?.(Number(option.Duration))
        else if (verifiedPlayer && purpose === 'download') throw new NotAvailable()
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
  confirmRecording
}: PlaybackRequest) {
  return sodaMedia(song, id, enhanced ? 1000000 : quality, purpose, signal, backups, confirmRecording)
}
