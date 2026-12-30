import { validPlaylistId } from '../../../shared/playlist'
import { entityPlays } from '../../../shared/playCount'
import { get } from '../../catalogue/catalogue'
import { collectionInfo } from '../../catalogue/collectionInfo'
import { miguPlaylistOwner } from '../../catalogue/miguAuthor'
import { obj, rowsOf } from '../../media/remote'

// 歌单详情和搜索补图共用同一解析入口，补图也必须校验来源编号和取消状态。
export async function playlistInfo(id: string, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!validPlaylistId('MG', id)) throw Error('id')
  const r = await get(
    'https://app.c.nf.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do?needSimple=00&resourceType=2021&resourceId=' +
      id,
    signal
  )
  const t = rowsOf(r.resource)[0]
  if (!t) throw Error('schema')
  const info = collectionInfo('MG', id, {
    id: t.musicListId,
    name: t.title,
    by: t.ownerName,
    owner: t.ownerId,
    tracks: t.musicNum,
    plays: entityPlays('MG', 'playlist', t),
    image: obj(t.imgItem).img,
    tags: t.tags,
    text: t.summary
  })
  miguPlaylistOwner(info, t)
  return info
}
