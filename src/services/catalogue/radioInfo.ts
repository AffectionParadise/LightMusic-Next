import { entityPlays } from '../../shared/playCount'
import { requireSource } from '../sources/registry'
import { validRadioId } from '../../shared/radio'
import type { PlaylistInfo } from '../../shared/playlist'
import { get, type Row } from './catalogue'
import { collectionInfo, type CollectionFields } from './collectionInfo'
import { obj, rowsOf } from '../media/remote'
import { dramaEpisodes } from './stations'
import { serviceError } from '../media/streamErrors'
import { ncWeapi } from '../integrations/neteaseApi'

export async function radioInfo(source: string, id: string, signal: AbortSignal): Promise<PlaylistInfo> {
  if (!validRadioId(source, id) || source === 'DB') throw Error('id')
  signal.throwIfAborted()
  const make = (d: CollectionFields) => {
    if (String(d.id) !== id) throw Error('schema id')
    return collectionInfo(source, id, d, 'radio')
  }
  if (source === 'NC') {
    const r = await ncWeapi('djradio/v2/get', { id }, signal)
    const t = obj(r.data),
      dj = obj(t.dj)
    return make({
      id: t.id,
      name: t.name,
      by: dj.nickname,
      owner: dj.userId,
      image: t.picUrl,
      tracks: t.programCount,
      plays: entityPlays(source, 'radio', t),
      text: t.desc,
      tags: [t.category, t.secondCategory]
    })
  }
  if (source === 'ME') {
    const r = await get('https://www.missevan.com/dramaapi/getdrama?drama_id=' + id, signal)
    if (r.success === false) throw Error('restricted')
    const info = obj(r.info),
      t = obj(info.drama)
    return make({
      id: t.id,
      name: t.name,
      by: t.author,
      owner: t.user_id,
      image: t.cover,
      text: t.abstract,
      tracks: dramaEpisodes(info, id).length,
      plays: entityPlays(source, 'radio', t),
      tags: [t.catalog_name, ...rowsOf(t.tags).map((x) => x.name)]
    })
  }
  if (source === 'XM') {
    if (id.startsWith('fm_')) {
      const stationInfo = requireSource(source).stationInfo
      if (!stationInfo) throw Error('source')
      return make(await stationInfo(id, signal))
    }
    const read = async (path: string): Promise<Row> => {
      const r = await get('https://www.ximalaya.com/' + path + '?albumId=' + id, signal)
      const data = obj(r.data)
      if (Number(r.ret) !== 200 || data.riskLevel || obj(data.albumPageMainInfo).isPublic === false)
        throw Error('restricted')
      if (String(data.albumId) !== id) throw Error('schema id')
      return data
    }
    const [main, brief] = await Promise.allSettled([
      read('revision/album/v1/simple'),
      read('tdk-web/seo/search/albumInfo')
    ])
    signal.throwIfAborted()
    if (main.status === 'rejected') throw main.reason
    const detail = obj(main.value.albumPageMainInfo)
    const count = brief.status === 'fulfilled' ? brief.value.trackCount : undefined
    return make({
      id: main.value.albumId,
      name: detail.albumTitle,
      owner: detail.anchorUid,
      by: detail.anchorName || detail.nickname,
      image: detail.cover,
      plays: entityPlays(source, 'radio', detail),
      tracks: count,
      text: detail.shortIntro || (brief.status === 'fulfilled' ? brief.value.albumIntro : undefined),
      tags: [detail.categoryTitle, ...(Array.isArray(detail.tags) ? detail.tags : [detail.tags])]
    })
  }
  // 音乐电台只提供目录入口，节目数不固定。
  const entry = async (kind: 'newRadio' | 'hotRadio') => {
    const page = await requireSource(source).browse({ source, kind, term: '', page: 1, signal })
    return page.items.find((t) => t.id === id && t.kind === 'radio')
  }
  // 咪咕时序页只列出当期的一小部分电台。优先按分类目录精确匹配，避免让时序页故障阻断常驻电台。
  let t
  if (source === 'MG') {
    t = await entry('hotRadio').catch((error) => {
      signal.throwIfAborted()
      if (!['format', 'network', 'offline'].includes(serviceError(error))) throw error
      return undefined
    })
    signal.throwIfAborted()
  }
  t ??= await entry('newRadio')
  if (!t) throw Error('schema id')
  return make({ id: t.id, name: t.name, plays: t.plays, tags: t.by ? [t.by] : [], image: t.image })
}
