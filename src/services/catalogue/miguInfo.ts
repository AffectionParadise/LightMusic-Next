import { mediaItem } from '../media/remote'
import { get } from './catalogue'

export async function miguInfo(id: string, signal: AbortSignal) {
  if (!/^[a-z0-9_-]{1,120}$/i.test(id)) throw Error('id')
  const r = await get(
    'https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do?copyrightId=' +
      id +
      '&resourceType=2',
    signal
  )
  return mediaItem(r.resource, id, 'copyrightId') || {}
}
