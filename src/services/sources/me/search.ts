import { parseItems } from '../../search/sourceSearch'
import { dramaEpisodes } from '../../catalogue/stations'
import { get, metadata } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { body, clean, field, json, obj, remoteTrack } from '../../media/remote'

export function decode(data: unknown): Local[] {
  const items = field(data, 'info', 'Datas')

  return parseItems(data, items, (t) => {
    return metadata(
      remoteTrack('ME', t.id, t.soundstr, t.username, t.drama_name, Number(t.duration) / 1000),
      t.front_cover || t.cover_image,
      {
        releaseId: t.drama_id,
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
  const existing = clean(sound.drama_id) === '0' ? '' : clean(sound.drama_id)
  const name = clean(sound.drama_name)
  if (!name || !existing) {
    try {
      const task = AbortSignal.any([signal, AbortSignal.timeout(3000)])
      const response = await get('https://www.missevan.com/dramaapi/getdramabysound?sound_id=' + id, task)
      const info = obj(response.info)
      const drama = obj(info.drama)
      const key = String(drama.id)
      const title = typeof drama.name === 'string' ? clean(drama.name) : ''
      if (
        response.success === true &&
        /^[1-9]\d{0,19}$/.test(key) &&
        title &&
        (!existing || existing === key) &&
        (!name || name === title) &&
        dramaEpisodes(info, key).some((e) => String(e.sound_id) === id && String(e.drama_id) === key)
      ) {
        if (!existing) sound.drama_id = key
        if (!name) sound.drama_name = title
      }
    } catch {
      // Standalone sounds may have no drama. Retain the verified sound even on malformed replies.
    }
    signal.throwIfAborted()
  }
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
