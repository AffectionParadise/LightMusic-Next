import { asRows, get, qqRequest, tiles, type Results } from './catalogue'
import { clean, field, rowsOf, obj, body, json } from '../media/remote'
import { kgCatalogue } from './kgCatalogue'
import { kgTag } from './taggedKugou'
type Tag = { id: string; special?: boolean; digest?: string }
type Tags = Map<string, Tag>
const cache = new Map<string, { expires: number; data: Tags }>()
export function clearPlaylistTags() {
  cache.clear()
}
export async function loadTags(source: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const hit = cache.get(source)
  if (hit && hit.expires > Date.now()) return hit.data
  const tags: Tags = new Map()
  const add = (name: unknown, id: unknown, digest?: string) => {
    const label = clean(name)
    if (
      label &&
      label.length <= 100 &&
      /^\d{1,15}$/.test(String(id)) &&
      tags.size < 500 &&
      !tags.has(label)
    )
      tags.set(label, { id: String(id), digest, special: digest === '43' })
  }
  switch (source) {
    case 'KG': {
      const r = await get('https://mobiles.kugou.com/api/v3/tag/list', signal).catch((error) => {
        signal.throwIfAborted()
        if (!(error instanceof Error && /^(?:HTTP 50[0234]|fetch failed)$/.test(error.message))) throw error
      })
      if (r && r.status === 1)
        for (const group of rowsOf(field(r, 'data', 'info')))
          for (const t of rowsOf(group.children)) add(t.name, t.id)
      const more = await kgCatalogue(
        '/pubsongs/v1/get_tags_by_type',
        AbortSignal.any([signal, AbortSignal.timeout(2500)]),
        {},
        { tag_type: 'collection', tag_id: 0, source: 3 }
      ).catch((error) => {
        if (!tags.size) throw error
      })
      if (more)
        for (const group of rowsOf(more.list))
          for (const tag of rowsOf(group.son)) add(tag.tag_name, tag.tag_id, 'collection')
      break
    }
    case 'QQ': {
      const r = await qqRequest(
        'playlist.PlaylistAllCategoriesServer',
        'get_all_categories',
        { qq: '' },
        signal
      )
      for (const g of asRows(r.v_group)) for (const t of rowsOf(g.v_item)) add(t.name, t.id)
      break
    }
    case 'ME': {
      const r = await get('https://www.missevan.com/malbum/recommand', signal)
      if (r.success === false) throw Error('restricted')
      for (const group of Object.values(obj(r.info)))
        if (Array.isArray(group)) for (const pair of group) if (Array.isArray(pair)) add(pair[1], pair[0])
      break
    }
    case 'KW': {
      const r = await get(
        'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagList?cmd=rcm_keyword_playlist&user=0&prod=kwplayer_pc_9.0.5.0&vipver=9.0.5.0&source=kwplayer_pc_9.0.5.0&loginUid=0&loginSid=0&appUid=76039576',
        signal
      )
      for (const group of asRows(r.data))
        for (const t of rowsOf(group.data)) add(t.name, t.id, String(t.digest ?? ''))
      break
    }
    default:
      throw Error('source')
  }
  signal.throwIfAborted()
  if (!tags.size) throw Error('schema')
  cache.set(source, { expires: Date.now() + 600000, data: tags })
  return tags
}
export async function playlistTags(
  source: string,
  kind: 'tags' | 'byTag',
  term: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  const tags = await loadTags(source, signal)
  if (kind === 'tags') return { songs: [], items: [], notes: [...tags.keys()] }
  const tag = tags.get(term)
  if (!tag) return { items: [], songs: [] }
  const { id } = tag
  if (source === 'KG') {
    if (tag.digest === 'collection') {
      try {
        return await kgTag({ source, kind, term, page, signal }, 'COLLECTION_TAG_KG', id)
      } catch (error) {
        signal.throwIfAborted()
        if (!(error instanceof Error && /^(?:schema$|HTTP 50[0234]|fetch failed)/.test(error.message)))
          throw error
      }
    }
    const r = await get(
      'https://mobiles.kugou.com/api/v3/tag/specialList?tagid=' + id + '&page=' + page + '&pagesize=30',
      signal
    )
    if (r.status !== 1) throw Error('schema')
    return tiles(source, 'playlist', field(r, 'data', 'info'), (t) => [
      t.specialid,
      t.specialname,
      t.username || t.singername,
      t.imgurl
    ])
  }
  if (source === 'QQ' && id !== '10000000') {
    const data = await qqRequest(
      'playlist.PlayListCategoryServer',
      'get_category_content',
      { titleid: Number(id), caller: '0', category_id: Number(id), size: 30, page: page - 1, use_page: 1 },
      signal
    )
    return tiles(source, 'playlist', field(data, 'content', 'v_item'), (r) => {
      const t = obj(r.basic)
      return [t.tid, t.title, obj(t.creator).nick, t.cover_url_medium || t.cover_url_big || t.cover]
    })
  }
  if (source === 'QQ') {
    const data = await qqRequest(
      'playlist.PlayListPlazaServer',
      'get_playlist_by_tag',
      { id: Number(id), sin: (page - 1) * 30, size: 30, order: 5, cur_page: page },
      signal
    )
    return tiles(source, 'playlist', data.v_playlist, (t) => [
      t.tid,
      t.title,
      obj(t.creator_info).nick,
      t.cover_url_medium || t.cover_url_big
    ])
  }
  if (source === 'ME') {
    const data = await get(
      'https://www.missevan.com/explore/tagalbum?order=1&tid=' + id + '&p=' + page + '&pagesize=30',
      signal
    )
    if (data.success === false) throw Error('restricted')
    return tiles(source, 'playlist', data.albums, (t) => [
      t.id,
      t.title,
      t.username,
      t.front_cover || t.cover_image
    ])
  }
  return kwTagPlaylists(id, tag.special === true, page, signal)
}
export async function kwTagPlaylists(id: string, special: boolean, page: number, signal: AbortSignal) {
  if (!/^\d+$/.test(id)) throw Error('schema')
  if (!special) {
    const data = await get(
      'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagPlayList?id=' + id + '&pn=' + page + '&rn=30',
      signal
    )
    return tiles('KW', 'playlist', field(data, 'data', 'data'), (t) => [t.id, t.name, t.uname, t.img])
  }
  // Some digest-43 directories (e.g. 241) have retired the group endpoint.
  // Only the same tag ID is eligible for the regular classified list.
  const data = json(
    await body('https://mobileinterfaces.kuwo.cn/er.s?type=get_pc_qz_data&f=web&id=' + id + '&prod=pc', signal)
  )
  signal.throwIfAborted()
  if (obj(data).result === 'error') return kwTagPlaylists(id, false, page, signal)
  const rows = asRows(data)
    .flatMap((g) => rowsOf(g.list))
    .slice((page - 1) * 30, page * 30)
  return tiles('KW', 'playlist', rows, (t) => [t.id, t.name, t.uname, t.img])
}
