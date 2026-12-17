import { metadata, type Row } from './catalogue'
import { obj, remoteTrack, rowsOf, clean } from '../media/remote'

// Java MeRadioInfoReq orders the three episode collections explicitly.
export function dramaEpisodes(info: Row, id: string) {
  const drama = obj(info.drama)
  if (drama.id != null && String(drama.id) !== id) throw Error('schema id')
  const groups = obj(info.episodes)
  const keys = ['episode', 'ft', 'music']
  if (!keys.some((k) => Array.isArray(groups[k]))) throw Error('schema')
  return keys.flatMap((k) => rowsOf(groups[k])).filter((t) => /^[1-9]\d*$/.test(String(t.sound_id)))
}

export function sound(t: Row) {
  return metadata(
    remoteTrack(
      'ME',
      t.sound_id || t.id,
      t.soundstr || t.name,
      t.username || t.author,
      t.albumTitle,
      Number(t.duration) / 1000
    ),
    t.front_cover || t.cover_image || t.cover,
    {
      download: t.download,
      payType: t.pay_type,
      needPay: t.need_pay || t.episode_vip || t.vip,
      releaseId: t.drama_id,
      credits: t.username && t.user_id ? [{ id: t.user_id, name: clean(t.username) }] : undefined
    }
  )
}
