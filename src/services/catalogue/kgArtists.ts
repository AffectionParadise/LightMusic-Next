import { obj } from '../media/remote'
import { tiles } from './catalogue'
import { kgCatalogue, kgClient } from './kgCatalogue'

// 酷狗直达入口和通用相关推荐共用请求，音源适配器无需反向加载其他平台的分发逻辑。
export async function similarKugouArtists(id: string, signal: AbortSignal) {
  if (!/^\d{1,120}$/.test(id)) throw Error('id')
  const { appid, clientver, clienttime, mid, key } = kgClient()
  const data = await kgCatalogue(
    '/v1/author/similar',
    signal,
    {},
    {
      appid: String(appid),
      clientver: String(clientver),
      clienttime: String(clienttime),
      mid,
      key,
      data: [{ author_id: id }]
    },
    'kmr.service.kugou.com'
  )
  const rows = Array.isArray(data.list) ? data.list[0] : undefined
  if (!Array.isArray(rows)) throw Error('schema')
  return tiles(
    'KG',
    'artist',
    rows.filter((t) => String(obj(t).author_id) !== id),
    (t) => [t.author_id, t.author_name, t.intro, t.sizable_avatar || t.avatar]
  )
}
