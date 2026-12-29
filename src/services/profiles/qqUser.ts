import { tiles, resultCount, type Results } from '../catalogue/catalogue'
import { collectionInfo } from '../catalogue/collectionInfo'
import { obj, clean, json, responseBytes } from '../media/remote'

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
  // 公开歌单接口缺少站点来源时会返回 5000，即使用户允许公开。隐私限制仍以各分类自己的响应为准。
  const response = await fetch('https://c.y.qq.com/' + path + '&format=json', {
    signal, redirect: 'manual', headers: { Referer: 'https://y.qq.com/' }
  })
  const r = obj(json((await responseBytes(response)).toString('utf8')))
  if (Number(r.code) !== 0) throw Error('restricted')
  const data = obj(r.data)
  if (data.encrypt_uin != null && data.encrypt_uin !== id) throw Error('schema id')
  const raw = created ? data.disslist : albums ? data.albumlist : data.cdlist
  const count = created ? undefined : resultCount(albums ? data.totalalbum : data.totaldiss)
  if (!Array.isArray(raw) && count !== 0) throw Error('schema')
  // 自建列表整份返回。先排除隐藏目录和占位，再分页，避免多出只有占位的尾页。
  const rows = (Array.isArray(raw) ? raw.map(obj) : []).filter((t) =>
    !created || ((t.dir_show == null || Number(t.dir_show) === 1) && /^[1-9]\d{0,18}$/.test(clean(t.tid || t.dissid))))
  const total = created ? rows.length : count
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
  // 直接输入编号时没有上游用户卡片，只使用回显了对应编号的公开昵称。
  if (created && page === 1 && data.encrypt_uin === id && clean(data.hostname) && result.items.length)
    result.album = collectionInfo('QQ', id, { name: data.hostname }, 'user')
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
  // Java 公开页同时请求两份列表，私有列表不能遮蔽公开列表。
  const [created, saved] = await Promise.allSettled([
    lists(id, 'created', page, signal),
    lists(id, 'saved', page, signal)
  ])
  signal.throwIfAborted()
  if (created.status === 'rejected' && saved.status === 'rejected') throw created.reason
  const available = [created, saved].flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []))
  const unique = new Map(available.flatMap((x) => x.items).map((t) => [t.id, t]))
  return {
    items: [...unique.values()], songs: [], more: available.some((x) => x.more),
    album: created.status === 'fulfilled' ? created.value.album : undefined
  }
}
