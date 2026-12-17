import { tiles, get, resultCount, type Results } from '../catalogue/catalogue'
import { obj, clean } from '../media/remote'

async function lists(
  id: string,
  kind: 'created' | 'saved' | 'albums',
  page: number,
  signal: AbortSignal
): Promise<Results> {
  const offset = (page - 1) * 30
  const created = kind === 'created'
  const albums = kind === 'albums'
  const path = created
    ? 'rsc/fcgi-bin/fcg_user_created_diss?hostUin=0&hostuin=' +
      id +
      '&sin=0&size=200&g_tk=5381&loginUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0'
    : 'fav/fcgi-bin/fcg_get_profile_order_asset.fcg?ct=20&cid=205360956&userid=' +
      id +
      '&reqtype=' +
      (albums ? 2 : 3) +
      '&sin=' +
      offset +
      '&ein=' +
      (offset + (albums ? 29 : 30))
  const r = await get('https://c.y.qq.com/' + path + '&format=json', signal)
  if (Number(r.code) !== 0) throw Error('restricted')
  const data = obj(r.data)
  const raw = created ? data.disslist : albums ? data.albumlist : data.cdlist
  const total = created
    ? Array.isArray(raw)
      ? raw.length
      : undefined
    : resultCount(albums ? data.totalalbum : data.totaldiss)
  if (!Array.isArray(raw) && total !== 0) throw Error('schema')
  const rows = Array.isArray(raw) ? raw.map(obj) : []
  const part = created ? rows.slice(offset, offset + 30) : rows
  const result = albums
    ? tiles('QQ', 'album', part, (t) => [
        t.albummid,
        t.albumname,
        t.singer || t.singername,
        'https://y.gtimg.cn/music/photo_new/T002R300x300M000' + t.albummid + '.jpg',
        { trackCount: resultCount(t.songnum) }
      ])
    : tiles(
        'QQ',
        'playlist',
        part.filter((t) => /^[1-9]\d{0,18}$/.test(clean(t.tid || t.dissid))),
        (t) => [
          t.tid || t.dissid,
          t.diss_name || t.dissname,
          t.nickname,
          t.diss_cover || t.logo,
          { creatorId: created ? id : undefined, trackCount: resultCount(t.song_cnt ?? t.songnum) }
        ]
      )
  return { ...result, total, more: total === undefined ? part.length >= 30 : offset + 30 < total }
}
export async function qqUser(
  id: string,
  kind: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (kind !== 'userId')
    return lists(
      id,
      kind === 'userCreatedId' ? 'created' : kind === 'userAlbumsId' ? 'albums' : 'saved',
      page,
      signal
    )
  // The Java public tab requests both lists. A private list must not hide a public one.
  const [created, saved] = await Promise.allSettled([
    lists(id, 'created', page, signal),
    lists(id, 'saved', page, signal)
  ])
  signal.throwIfAborted()
  if (created.status === 'rejected' && saved.status === 'rejected') throw created.reason
  const available = [created, saved].flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []))
  const unique = new Map(available.flatMap((x) => x.items).map((t) => [t.id, t]))
  return { items: [...unique.values()], songs: [], more: available.some((x) => x.more) }
}
