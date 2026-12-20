import {
  asRows,
  get,
  metadata,
  qqRequest,
  qqPlaylistTile,
  tiles,
  tracks,
  seconds,
  type Context,
  type Results
} from './catalogue'
import { field, rowsOf, obj, remoteTrack, credits, clean } from '../media/remote'
import { decodeSongs } from '../online'
import { localPage, pageRows, combineTagged } from './tagResults'
import type { TagParams } from '../../shared/recommendations'

// Cursors are provider timestamps, not ordinary list offsets. Keep recent page
// boundaries per category, including the preceding IDs for inclusive boundaries.
type Boundary = { time: number; ids: Set<string> }
const boundaries = new Map<string, Map<number, Boundary>>()
export async function premium(cat: string, page: number, signal: AbortSignal): Promise<Results> {
  const pages = page === 1 ? new Map<number, Boundary>() : boundaries.get(cat)
  const previous = pages?.get(page)
  if (!pages || (page > 1 && !previous)) return { items: [], songs: [], more: false }
  const r = await get('https://music.163.com/api/playlist/highquality/list?cat=' + encodeURIComponent(cat)
    + '&lasttime=' + (previous?.time || 0) + '&limit=30&total=true', signal)
  signal.throwIfAborted()
  if (r.code != null && r.code !== 200) throw Error('schema ' + r.code)
  const list = asRows(r.playlists)
  const time = Number(list.at(-1)?.updateTime)
  const next = Number.isSafeInteger(time) && time > 0 && (!previous || time < previous.time)
  const seen = new Set(previous?.ids)
  const distinct = list.filter(t => {
    const key = String(t.id)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const result = tiles('NC', 'playlist', distinct, t => [t.id, t.name, obj(t.creator).nickname, t.coverImgUrl])
  const more = !!result.items.length && next && (typeof r.more === 'boolean' ? r.more : list.length >= 30)
  if (page === 1) {
    if (boundaries.size >= 64) boundaries.delete(boundaries.keys().next().value!)
    boundaries.set(cat, pages)
  }
  if (more) pages.set(page + 1, { time, ids: new Set(list.map(t => String(t.id))) })
  else pages.delete(page + 1)
  if (pages.size > 100) pages.delete(pages.keys().next().value!)
  return { ...result, more }
}

export async function ncTag(ctx: Context, key: string, p: string, params: TagParams): Promise<Results> {
  const { page, signal } = ctx,
    offset = (page - 1) * 30
  const q = encodeURIComponent(p)
  const slice = '&limit=30&offset=' + offset
  const read = (path: string) => get('https://music.163.com/api/' + path, signal)
  if (key.startsWith('STYLE_')) {
    const type =
      key === 'STYLE_PLAYLIST_NC'
        ? 'playlist'
        : key === 'STYLE_ALBUM_NC'
          ? 'album'
          : key === 'STYLE_ARTIST_NC'
            ? 'artist'
            : 'song'
    const data = obj(
      (
        await read(
          'style-tag/home/' +
            type +
            '?tagId=' +
            q +
            '&cursor=' +
            offset +
            '&size=30&sort=' +
            (ctx.kind === 'new' ? 1 : 0)
        )
      ).data
    )
    const rows = data[type === 'playlist' ? type : type + 's']
    const result =
      type === 'song'
        ? { items: [], songs: decodeSongs('NC', { result: { songs: asRows(rows) } }) }
        : tiles('NC', type, rows, (t) => [
            t.id,
            t.name,
            t.artists || t.artistName || obj(t.creator).nickname,
            t.cover || t.coverImgUrl || t.picUrl || t.img1v1Url
          ])
    const meta = obj(data.page)
    return { ...result, more: typeof meta.more === 'boolean' ? meta.more : undefined }
  }
  if (key === 'NEW_ALBUM_NC') {
    const albums = async (current: boolean) => {
      const now = new Date()
      const r = await read(
        current
          ? 'discovery/new/albums/area?area=' +
              q +
              '&type=new&offset=0&limit=50&year=' +
              now.getFullYear() +
              '&month=' +
              (now.getMonth() + 1) +
              '&total=false&rcmd=true'
          : 'album/new?area=' + q + slice + '&total=true'
      )
      const list = current ? [...rowsOf(r.weekData), ...rowsOf(r.monthData)] : asRows(r.albums)
      const result = tiles('NC', 'album', current ? pageRows(list, page) : list, (t) => [
        t.id,
        t.name,
        t.artists || obj(t.artist).name,
        t.picUrl || t.blurPicUrl
      ])
      return current
        ? localPage(result, list.length, page)
        : { ...result, more: typeof r.total === 'number' ? r.total > offset + 30 : list.length >= 30 }
    }
    return combineTagged([albums(false), albums(true)], signal)
  }
  if (key === 'HIGH_QUALITY_PLAYLIST_NC') return premium(p, page, signal)
  if (key === 'PICKED_PLAYLIST_NC') {
    const playlists = async (order: string) => {
      const r = await read('playlist/list?order=' + order + '&cat=' + q + slice + '&total=true')
      const result = tiles('NC', 'playlist', r.playlists, (t) => [
        t.id,
        t.name,
        obj(t.creator).nickname,
        t.coverImgUrl
      ])
      return {
        ...result,
        more: !!order && (typeof r.more === 'boolean' ? r.more : result.items.length >= 30)
      }
    }
    return combineTagged([playlists('hot'), playlists('new')], signal)
  }
  if (key === 'CAT_HOT_RADIO_NC' || key === 'CAT_REC_RADIO_NC') {
    const hot = key === 'CAT_HOT_RADIO_NC'
    const list = asRows(
      (await read('djradio/' + (hot ? 'hot' : 'recommend') + '?cateId=' + q + (hot ? slice : ''))).djRadios
    )
    const result = tiles('NC', 'radio', hot ? list : pageRows(list, page), (t) => [
      t.id,
      t.name,
      obj(t.dj).nickname,
      t.picUrl
    ])
    return hot ? result : localPage(result, list.length, page)
  }
  if (key === 'ARTIST_RANK_LIST_NC') {
    const list = asRows(field(await read('toplist/artist?type=' + q + '&limit=100'), 'list', 'artists'))
    return localPage(
      tiles('NC', 'artist', pageRows(list, page), (t) => [t.id, t.name, t.alias, t.picUrl || t.img1v1Url]),
      list.length,
      page
    )
  }
  if (key === 'CAT_ARTIST_NC') {
    const [type, area, initial] = p.split(' ')
    const r = await read('v1/artist/list?type=' + type + '&area=' + area + '&initial=' + initial + slice)
    return {
      ...tiles('NC', 'artist', r.artists, (t) => [t.id, t.name, t.alias, t.picUrl || t.img1v1Url]),
      more: typeof r.more === 'boolean' ? r.more : undefined
    }
  }
  if (key === 'LANG_DI_ALBUM_NC') {
    const r = await read('vipmall/appalbum/album/style?area=' + q + slice)
    return tiles('NC', 'album', r.albumProducts, (t) => [
      t.albumId,
      t.albumName,
      t.artistName || t.artists,
      t.coverUrl
    ])
  }
  if (key === 'ALL_MV_NC' || key === 'MV_RANK_NC') {
    const video = async (path: string, local = false) => {
      const r = await read(path),
        list = asRows(r.data)
      const result = tracks(local ? pageRows(list, page) : list, (t) =>
        metadata(
          remoteTrack('NC', t.id, t.name, t.artistName || t.artists, 'MV', Number(t.duration) / 1000, true),
          t.cover || t.imgurl || t.picUrl,
          { credits: credits(t.artists) }
        )
      )
      return local ? localPage(result, list.length, page) : result
    }
    if (key === 'MV_RANK_NC')
      return combineTagged(
        [
          video('mv/toplist?area=' + (p === '全部' ? '' : q) + slice),
          video('mv/first?area=' + q + '&limit=100', true)
        ],
        signal
      )
    const tags = JSON.stringify({ area: params.MV_RANK_NC || '全部', type: p, order: '上升最快' })
    return video('mv/all?tags=' + encodeURIComponent(tags) + slice)
  }
  throw Error('schema nc tag')
}

export async function qqTag({ page, signal }: Context, key: string, p: string, params: TagParams) {
  const start = (page - 1) * 30
  if (key === 'RECOMMEND_MV_QQ') {
    const r = await qqRequest(
      'MvService.MvInfoProServer',
      'GetAllocMvInfo',
      { area_id: Number(p), version_id: Number(params.RECOMMEND_MV_QQ_2), start, size: 30, order: 1 },
      signal
    )
    return tracks(r.list, (t) =>
      metadata(
        remoteTrack('QQ', t.vid, t.title || t.mvtitle, t.singers || t.singer_name, 'MV', t.duration, true),
        t.picurl
      )
    )
  }
  if (key === 'ARTIST_RANK_QQ') {
    const [sex, genre, index, area] = p.split(' ').map(Number)
    const r = await qqRequest(
      'Music.SingerListServer',
      'get_singer_list',
      { area, sex, genre, index, sin: (page - 1) * 80, cur_page: page },
      signal
    )
    return tiles('QQ', 'artist', r.singerlist, (t) => [
      t.singer_mid,
      t.singer_name,
      t.country,
      t.singer_pic
    ])
  }
  const all = p === '10000000'
  const data = all
    ? await qqRequest(
        'playlist.PlayListPlazaServer',
        'get_playlist_by_tag',
        { id: Number(p), sin: start, size: 30, order: key === 'NEW_PLAYLIST_QQ' ? 2 : 5, cur_page: page },
        signal
      )
    : await qqRequest(
        'playlist.PlayListCategoryServer',
        'get_category_content',
        { titleid: Number(p), caller: '0', category_id: Number(p), page: page - 1, size: 30, use_page: 1 },
        signal
      )
  return tiles('QQ', 'playlist', all ? data.v_playlist : field(data, 'content', 'v_item'), qqPlaylistTile)
}

export async function biliTag({ page, signal }: Context, key: string, p: string) {
  const weekly = key === 'POP_SERIES_VIDEO_BI'
  const fetchList = async (path: string, local: boolean) => {
    const r = await get('https://api.bilibili.com/x/web-interface/' + path, signal)
    if (r.code === -352 || r.code === -412) throw Error('restricted')
    if (r.code !== 0) throw Error('schema ' + r.code)
    const data = obj(r.data),
      list = asRows(path.startsWith('newlist?') ? data.archives : data.list || data.archives)
    const result = tracks(local ? pageRows(list, page) : list, (t) => {
      const owner = obj(t.owner),
        name = clean(owner.name || t.author)
      return metadata(remoteTrack('BI', t.bvid, t.title, name, 'MV', seconds(t.duration), true), t.pic, {
        credits: [{ id: owner.mid || t.mid, name }]
      })
    })
    return local ? localPage(result, list.length, page) : result
  }
  const id = encodeURIComponent(p)
  if (weekly) return fetchList('popular/series/one?number=' + id, true)
  const rank = fetchList('ranking/v2?type=all&rid=' + id, true)
  const recent = fetchList('dynamic/region?rid=' + id + '&pn=' + page + '&ps=30', false)
    .catch(async error => {
      // newlist can repeat the first page for every pn. Only use it as a preview.
      if (page !== 1 || !/^schema -404$|^HTTP 404$/.test(error.message)) throw error
      const first = await fetchList('newlist?rid=' + id + '&pn=1&ps=30', false)
      if (!first.songs.length) throw error
      return { ...first, more: false }
    })
  const merged = await combineTagged([rank,recent],signal)
  const [chart,latest] = await Promise.allSettled([rank,recent])
  if (chart.status==='rejected' || latest.status==='rejected')
    merged.bili={partial:chart.status==='rejected'?'recent':'ranking'}
  return merged
}
