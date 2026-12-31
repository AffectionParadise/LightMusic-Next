import { asRows, get, resultCount, tiles, tracks, type Results, type Row } from '../../catalogue/catalogue'
import { collectionInfo } from '../../catalogue/collectionInfo'
import { biliSigned } from '../../integrations/biliQuery'
import { clean, obj, rowsOf, responseBytes, json } from '../../media/remote'
import { audioSong } from '../../media/biliAudio'
import { picture } from '../../../shared/picture'
import { api, bv, checked, numberId, optional, read, video } from './common'

export async function folderData(ml: string, page: number, signal: AbortSignal) {
  if (!numberId(ml)) throw Error('id')
  const data = obj(
    await read('v3/fav/resource/list?media_id=' + ml + '&platform=web&pn=' + page + '&ps=20', signal)
  )
  const info = obj(data.info)
  if (String(info.id) !== ml) throw Error('schema folder')
  if (Number(info.attr) & 1 || Number(info.state) < 0) throw Error('restricted')
  return data
}
function folderInfo(data: Row) {
  const info = obj(data.info),
    upper = obj(info.upper)
  return collectionInfo('BI', 'ml' + info.id, {
    name: info.title,
    by: upper.name,
    owner: upper.mid,
    image: info.cover,
    text: info.intro,
    tracks: info.media_count,
    plays: obj(info.cnt_info).play
  })
}
function seasonId(t: Row) {
  const mid = numberId(t.mid),
    season = numberId(t.season_id),
    series = numberId(t.series_id)
  if (mid && (season || series)) return (season ? 'season' : 'series') + mid + '_' + (season || series)
}
export function seasonCards(data: Row[]) {
  return tiles('BI', 'playlist', data, (t) => [
    seasonId(t),
    t.name || t.title,
    t.description,
    t.cover,
    { trackCount: resultCount(t.total || t.ep_count), creatorId: numberId(t.mid) }
  ])
}
export async function folder(
  ml: string,
  page: number,
  signal: AbortSignal,
  expected?: { owner: string; name: string }
): Promise<Results> {
  const data = await folderData(ml, page, signal)
  const summary = folderInfo(data)
  if (expected && (summary.ownerId !== expected.owner || summary.item.name !== expected.name))
    throw Error('schema owner')
  const media = asRows(data.medias ?? [])
  const groups: Row[] = []
  const result = tracks(media, (t) => {
    if (!numberId(t.id) || Number(t.attr) & 1 || Number(t.state) < 0) return []
    const upper = obj(t.upper)
    const row = { ...t, playCount: obj(t.cnt_info).play }
    if (Number(t.type) === 2) return video(row)
    if (Number(t.type) === 12) return audioSong({ ...row, uid: upper.mid, uname: upper.name })
    if (Number(t.type) === 21) groups.push({ ...t, season_id: t.id, mid: upper.mid })
    return []
  })
  result.items = seasonCards(groups).items
  const partial = result.items.length + result.songs.length < media.length
  return {
    ...result,
    album: !expected && page === 1 ? summary : undefined,
    more: media.length > 0 && (typeof data.has_more === 'boolean' ? data.has_more : media.length === 20),
    total: summary.tracks,
    bili: partial ? { partial: 'filtered' } : undefined
  }
}
const groupId = /^(season|series)([1-9]\d{0,22})_([1-9]\d{0,23})$/
// 仅记录创作者公开分组的出处，媒体与可用性须另查。
const directoryPages = new Map<string, number>()
async function directory(mid: string, page: number, signal: AbortSignal) {
  const path = 'polymer/web-space/seasons_series_list?mid=' + mid + '&page_num=' + page + '&page_size=20'
  const first = await get(api + path, signal).catch((error) => {
    signal.throwIfAborted()
    if (error instanceof Error && error.message === 'HTTP 412') return { code: -412 }
    throw error
  })
  const home = [-352, -412].includes(Number(first.code))
  const result = home
    ? await biliSigned(
        'polymer/web-space/home/seasons_series',
        { mid, page_num: String(page), page_size: '20' },
        signal
      )
    : first
  const items = obj(obj(checked(result)).items_lists)
  if (
    !Array.isArray(items.seasons_list) &&
    !Array.isArray(items.series_list) &&
    obj(items.page).total !== 0
  )
    throw Error('schema directory')
  const current = obj(items.page).page_num
  if (current != null && Number(current) !== page) throw Error('schema page')
  // 空间首页的 page.total 在空列表和满 20 项时都可能为 1，不能据此展示总数或停止翻页。
  return { items, home, total: home ? undefined : resultCount(obj(items.page).total) }
}
async function publicSeason(
  term: string,
  mid: string,
  id: string,
  page: number,
  signal: AbortSignal
): Promise<Row> {
  const { items } = await directory(mid, directoryPages.get(term) || 1, signal)
  const group = rowsOf(items.seasons_list).find(
    (t) => String(obj(t.meta).season_id) === id && String(obj(t.meta).mid) === mid
  )
  if (!group) throw Error('restricted')
  const meta = obj(group.meta)
  let list = rowsOf(group.archives).filter((t) => bv(t.bvid) && numberId(t.aid))
  const total = resultCount(meta.total)
  if (list.length && (total == null || total > list.length)) {
    // 目录可能只列最新几集，优先采用已核实完整的内嵌季列表。
    const seed = list[0]
    const inline = await optional(signal, async (s) => {
      const info = obj(await read('web-interface/view?bvid=' + seed.bvid, s))
      const season = obj(info.ugc_season)
      if (
        info.bvid !== seed.bvid ||
        String(info.aid) !== String(seed.aid) ||
        String(season.id) !== id ||
        String(season.mid) !== mid
      )
        return
      const episodes = rowsOf(season.sections).flatMap((section) => rowsOf(section.episodes))
      return episodes.flatMap((t) => {
        const arc = obj(t.arc)
        if (
          String(t.season_id) !== id ||
          !bv(t.bvid) ||
          !numberId(t.aid) ||
          (arc.aid != null && String(arc.aid) !== String(t.aid))
        )
          return []
        return [{ ...arc, aid: t.aid, bvid: t.bvid, title: arc.title || t.title }]
      })
    })
    if (
      inline &&
      inline.length > list.length &&
      inline.some((t) => t.bvid === seed.bvid) &&
      new Set(inline.map((t) => t.bvid)).size === inline.length
    )
      list = inline
  }
  if (!list.length || (page > 1 && (page - 1) * 30 >= list.length)) throw Error('restricted')
  return {
    meta,
    archives: list.slice((page - 1) * 30, page * 30),
    page: { page_num: page, page_size: 30, total: total ?? list.length },
    available: list.length,
    preview: total == null || list.length < total
  }
}
async function groupData(term: string, page: number, signal: AbortSignal): Promise<Row> {
  const match = groupId.exec(term)
  if (!match) throw Error('id')
  const [, kind, mid, id] = match
  const path =
    kind === 'season'
      ? 'polymer/web-space/seasons_archives_list?mid=' +
        mid +
        '&season_id=' +
        id +
        '&page_num=' +
        page +
        '&page_size=30'
      : 'series/archives?mid=' + mid + '&series_id=' + id + '&pn=' + page + '&ps=30'
  let data: Row
  if (kind === 'season') {
    const response = await fetch(api + path, {
      signal,
      redirect: 'error',
      credentials: 'omit',
      headers: { Referer: 'https://space.bilibili.com/' + mid }
    })
    if (response.status === 412) {
      await response.body?.cancel()
      return publicSeason(term, mid, id, page, signal)
    }
    const r = obj(json((await responseBytes(response)).toString('utf8')))
    if ([-352, -412].includes(Number(r.code))) return publicSeason(term, mid, id, page, signal)
    data = obj(checked(r))
  } else data = obj(await read(path, signal))
  const meta = obj(data.meta)
  if (
    (meta.mid != null && String(meta.mid) !== mid) ||
    (meta[kind + '_id'] != null && String(meta[kind + '_id']) !== id)
  )
    throw Error('schema group')
  const paging = obj(data.page)
  if (Number(paging.page_num || paging.num || page) !== page) throw Error('schema page')
  return data
}
export async function collectionDetails(id: string, signal: AbortSignal) {
  if (id.startsWith('ml')) return folderInfo(await folderData(id.slice(2), 1, signal))
  const match = groupId.exec(id)
  if (!match) throw Error('id')
  const [, kind, mid, num] = match
  const data =
    kind === 'season'
      ? await groupData(id, 1, signal)
      : obj(await read('series/series?series_id=' + num, signal))
  return groupSummary(id, mid, kind, num, data)
}
function groupCover(data: Row) {
  const cover = picture(obj(data.meta).cover)
  if (cover) return cover
  for (const t of rowsOf(data.archives)) {
    if (!bv(t.bvid) || Number(t.state) < 0) continue
    const image = picture(t.pic)
    if (image) return image
  }
}
function groupSummary(id: string, mid: string, kind: string, num: string, data: Row) {
  const m = obj(data.meta)
  if (String(m.mid) !== mid || String(m[kind + '_id']) !== num) throw Error('schema id')
  return collectionInfo('BI', id, {
    name: m.name || m.title,
    owner: mid,
    image: groupCover(data),
    tracks: m.total,
    text: m.description
  })
}
export async function collection(term: string, page: number, signal: AbortSignal): Promise<Results> {
  if (term.startsWith('ml')) return folder(term.slice(2), page, signal)
  const data = await groupData(term, page, signal)
  const paging = obj(data.page)
  const count = paging.total ?? paging.count
  const [, kind, mid, id] = groupId.exec(term)!
  // 空系列会返回 null，只有分页明确为零时才视作空列表，缺失或异常的字段仍报错。
  const empty = kind === 'series' && data.archives === null && (count === 0 || count === '0')
  const list = empty ? [] : asRows(data.archives)
  const total = resultCount(count)
  const size = resultCount(paging.page_size ?? paging.size) || 30
  const available = resultCount(data.available) ?? total
  const result = tracks(list, (t) => (Number(t.state) < 0 ? [] : video(t)))
  const meta = obj(data.meta)
  return {
    ...result,
    album:
      page === 1 && kind === 'season' && meta.mid && meta.season_id && clean(meta.name || meta.title)
        ? groupSummary(term, mid, kind, id, data)
        : undefined,
    total,
    bili: data.preview
      ? { partial: 'seasonPreview' }
      : result.songs.length < list.length
        ? { partial: 'filtered' }
        : undefined,
    more: list.length > 0 && (available != null ? page * size < available : list.length === size)
  }
}
export async function userExtras(
  kind: string,
  id: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (!numberId(id)) throw Error('id')
  if (kind === 'userSavedId') {
    const data = obj(await read('v3/fav/folder/created/list-all?up_mid=' + id, signal))
    const list = rowsOf(data.list).filter(
      (t) => String(t.mid) === id && numberId(t.id) && !(Number(t.attr) & 1)
    )
    const result = tiles('BI', 'playlist', list.slice((page - 1) * 30, page * 30), (t) => [
      'ml' + t.id,
      t.title,
      '',
      t.cover,
      { creatorId: id, trackCount: resultCount(t.media_count) }
    ])
    return { ...result, total: list.length, more: page * 30 < list.length }
  }
  if (kind === 'userCollectionsId') {
    const { items, home, total } = await directory(id, page, signal)
    const groups = [...rowsOf(items.seasons_list), ...rowsOf(items.series_list)]
      .map((t): Row => {
        const meta = obj(t.meta)
        return { ...meta, cover: groupCover(t) }
      })
      .filter((t) => String(t.mid) === id)
    for (const group of groups) {
      const key = seasonId(group)
      if (!key) continue
      if (directoryPages.size >= 128) directoryPages.delete(directoryPages.keys().next().value!)
      directoryPages.set(key, page)
    }
    // 空间首页可能只给出一部分分组，即使不足一页也需要保留原页的手动重试。
    return {
      ...seasonCards(groups),
      total,
      more: total != null ? page * 20 < total : groups.length === 20,
      bili: home ? { partial: 'directoryPreview' } : undefined
    }
  }
  const [top, works] = await Promise.all(
    ['top/arc', 'masterpiece'].map((path) =>
      optional(signal, (s) => read('space/' + path + '?vmid=' + id, s))
    )
  )
  if (top === undefined && works === undefined) throw Error('restricted')
  const seen = new Set<string>()
  const results = tracks([obj(top), ...rowsOf(works)], (t) => {
    if (String(obj(t.owner).mid || t.mid) !== id) return []
    const key = clean(t.bvid)
    if (seen.has(key)) return []
    seen.add(key)
    return video(t)
  })
  return { ...results, more: false }
}
