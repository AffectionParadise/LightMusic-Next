import { setFlag } from '../../../shared/access'
import { parseItems } from '../../search/sourceSearch'
import { metadata } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { body, clean, field, json, obj, remoteTrack } from '../../media/remote'

export function decode(data: unknown): Local[] {
  const items = field(data, 'info', 'Datas')

  return parseItems(data, items, (t) => {
    return metadata(
      remoteTrack('ME', t.id, t.soundstr, t.username, t.drama_name, Number(t.duration) / 1000),
      t.front_cover,
      {
        releaseId: t.drama_id,
        payType: t.pay_type,
        needPay: [t.need_pay, t.episode_vip, t.is_paid, t.vip].find(setFlag) ?? t.need_pay ?? t.episode_vip,
        download: t.download,
        credits: [{ id: t.user_id || t.userId, name: clean(t.username) }]
      }
    )
  })
}
export async function program(id: string, signal: AbortSignal) {
  if (!/^[1-9]\d{0,19}$/.test(id)) throw Error('id')
  const data = obj(json(await body('https://www.missevan.com/sound/getsound?soundid=' + id, signal)))
  const sound = obj(field(data, 'info', 'sound'))
  if (
    data.success === false ||
    String(sound.id) !== id ||
    (sound.sound_id != null && String(sound.sound_id) !== id)
  )
    throw Error('schema id')
  return decode({ info: { Datas: [sound] } })
}
export async function search(
  q: string,
  page: number,
  signal: AbortSignal,
  categoryId = ''
): Promise<Local[]> {
  const term = encodeURIComponent(q)
  const url =
    'https://www.missevan.com/sound/getsearch?cid=' +
    encodeURIComponent(categoryId) +
    '&type=3&page_size=30&p=' +
    page +
    '&s=' +
    term
  const text = await body(url, signal)
  return decode(json(text))
}
