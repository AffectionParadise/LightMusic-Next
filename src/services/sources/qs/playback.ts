import {
  allowed,
  checkAudioAccess,
  checkLength,
  mirrors,
  mediaHost,
  NotAvailable
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { audioRequests } from '../../../shared/quality'
import { explicitDownload, offFlag, setFlag } from '../../../shared/access'
import { field, obj, mediaRows } from '../../media/remote'
import { get } from '../../catalogue/catalogue'

const clear = (value: unknown) => value == null || offFlag(value)
const levels = {
  128000: 'medium', 192000: 'higher', 320000: 'highest', 999000: 'lossless', hires: 'hi_res'
}

async function offers({ song, id, signal, purpose }: PlaybackRequest) {
  allowed(!song.video && /^\d{1,24}$/.test(id))
  const data = await get(
    'https://beta-luna.douyin.com/luna/h5/seo_track?track_id=' + id + '&device_platform=web',
    signal
  )
  const track = obj(field(data, 'seo_track', 'track'))
  allowed(String(track.id) === id)
  if (!clear(track.is_trial)) throw new NotAvailable('preview')
  checkLength(song, Number(track.duration) / 1000)
  const player = URL.parse(String(field(data, 'track_player', 'url_player_info')))
  allowed(player && player.origin === 'https://vod-luna.douyin.com' && !player.username && !player.password)
  const result = await get(player.href, signal)
  const delivery = obj(field(result, 'Result', 'Data'))
  checkAudioAccess(purpose, result, delivery)
  return { song, purpose, track, result, delivery }
}

// 一次返回全部版本。只在同一轮选档内复用清单，播放、下载和后续续签均重新核验。
const batches = new WeakMap<NonNullable<PlaybackRequest['attempted']>, Awaited<ReturnType<typeof offers>>>()

export async function media(request: PlaybackRequest) {
  const { song, purpose, requested, attempted, backups, confirmRecording, confirmChecksum } = request
  const cached = attempted && batches.get(attempted)
  const batch = cached?.song === song && cached.purpose === purpose ? cached : await offers(request)
  if (attempted) batches.set(attempted, batch)
  const { track, result, delivery } = batch
  const choices = mediaRows(delivery.PlayInfoList)
  const label = obj(track.label_info)
  const full = Number(track.duration) / 1000 || song.duration
  const excerpt = (row: Record<string, unknown>) =>
    !clear(row.IsTrial) ||
    (!row.EncryptionMethod &&
      !row.PlayAuth &&
      [row.MainPlayUrl, row.BackupPlayUrl].flat().some((url) => typeof url === 'string' && !!url) &&
      Number(row.Duration) > 0 &&
      full > 0 &&
      Number(row.Duration) < full - Math.max(3, full * 0.02))
  // 试听响应有时仅含高于用户音质上限的一个档位，直接报告受限，禁止选择或打开该档位。
  if (choices.length && choices.every(excerpt)) throw new NotAvailable('preview')
  let missing = Array.isArray(delivery.PlayInfoList) && delivery.PlayInfoList.length === 0
  let denied = false
  let preview = false
  for (const tier of audioRequests('QS', requested)) {
    if (tier === 'master' || tier === 'atmosphere' || attempted?.has(tier)) continue
    attempted?.add(tier)
    const level = levels[tier]
    for (const option of choices) {
      if (
        option.Quality !== level ||
        option.EncryptionMethod ||
        option.PlayAuth ||
        !(Number(option.Duration) > 0)
      )
        continue
      if (excerpt(option)) {
        preview = true
        continue
      }
      checkAudioAccess(purpose, option)
      if (purpose === 'download' && !explicitDownload(option)) {
        const detail = obj(field(label, 'quality_map', level, 'download_detail'))
        if (
          [label.only_vip_download, label.need_purchase, detail.need_vip, detail.need_purchase].some(
            setFlag
          ) ||
          (Array.isArray(label.quality_only_vip_can_download) &&
            label.quality_only_vip_can_download.includes(level))
        ) {
          denied = true
          continue
        }
      }
      checkLength(song, option.Duration)
      checkLength({ ...song, duration: Number(track.duration) / 1000 }, option.Duration)
      const addresses = [option.MainPlayUrl, option.BackupPlayUrl].flat()
      if (
        addresses.every((url) => url == null || url === '') &&
        (!song.duration || Math.abs(Number(option.Duration) - song.duration) <= 3)
      )
        missing = true
      const urls = addresses.filter((v) => {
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
  if (denied) throw new NotAvailable('audio-download')
  if (preview) throw new NotAvailable('preview')
  throw new NotAvailable(purpose === 'download' && missing ? 'audio-download' : 'unavailable')
}
