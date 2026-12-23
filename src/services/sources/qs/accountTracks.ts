import { accountCard } from '../../integrations/accountCards'
import {
  type AccountItem,
  type AccountClient,
  type ProviderAccount
} from '../../integrations/sourceAccount'
import { obj, rowsOf } from '../../media/remote'
import { decode } from './search'

type Row = Record<string, unknown>
type Read = (client: AccountClient, route: string, body?: Row, params?: URLSearchParams) => Promise<Row>
const identifier = (id: unknown) => (typeof id === 'string' || Number.isSafeInteger(id)) && /^[1-9]\d{0,23}$/.test(String(id))
function song(row: Row) {
  const entity = obj(row.entity)
  if (row.type === 'video' || entity.video) return []
  const card = obj(row.card)
  const raw = obj(
    obj(entity.track_wrapper).track ??
      entity.track ??
      row.track ??
      row.media ??
      card.media ??
      card.track ??
      row.resource ??
      row.item ??
      row
  )
  const id = raw.id ?? raw.track_id ?? raw.media_id
  const name = raw.name ?? raw.track_name ?? raw.title
  if (!identifier(id) || typeof name !== 'string' || !name.trim()) return []
  const artists = rowsOf(raw.artists ?? raw.artist_list ?? raw.artists_v2).map((a) => ({
    ...a,
    id: a.id ?? a.artist_id,
    name: a.simple_display_name ?? obj(a.user_info).nickname ?? a.name ?? a.artistName ?? a.singerName
  }))
  const track = {
    ...raw,
    id,
    name,
    artists,
    album: {
      ...obj(raw.album),
      id: obj(raw.album).id ?? raw.album_id,
      name: obj(raw.album).name ?? raw.album_name ?? (typeof raw.album === 'string' ? raw.album : undefined)
    },
    duration: raw.duration ?? raw.duration_ms
  }
  return decode({ result_groups: [{ data: [{ entity: { track } }] }] })
}

function feedRows(data: Row) {
  const nested = obj(data.data)
  let first: unknown[] | undefined
  for (const raw of [
    data.items,
    data.media_resources,
    nested.items,
    nested.media_resources,
    obj(data.extra).items,
    data.tracks,
    nested.tracks,
    data.cards,
    nested.cards
  ]) {
    if (!Array.isArray(raw)) continue
    if (!first?.length) first = raw
    const tracks = rowsOf(raw).flatMap(song)
    if (tracks.length) return { tracks, total: raw.length }
  }
  if (!first) throw Error('invalid')
  return { tracks: [], total: first.length }
}

function directory(data: Row, mixed: boolean, user: string) {
  const raw = mixed ? data.mixed_collections : (data.playlists ?? data.playlist_list)
  const total = Number(data.total_num)
  const rows = raw === undefined && (data.total_num === 0 || data.total_num === '0') ? [] : raw
  if (!Array.isArray(rows)) throw Error('invalid')
  const items = rowsOf(rows).flatMap<AccountItem>((entry) => {
    if (mixed && entry.item_type === 'track' && entry.track) return song(entry).map((song) => ({ song }))
    if (mixed && (entry.item_type === 'album' || entry.item_type === 'artist')) {
      const detail = obj(entry[entry.item_type])
      const title = detail.name ?? detail.title
      return typeof title === 'string' && title.trim() && identifier(detail.id)
        ? [{ title, ...accountCard(detail, { people: entry.item_type === 'artist' }),
          entity: { kind: entry.item_type === 'artist' ? 'artistId' : 'albumId', id: String(detail.id) } }]
        : []
    }
    if (mixed && entry.item_type != null && entry.item_type !== 'playlist') return []
    const info = mixed ? obj(entry.playlist) : entry
    const row = obj(info.base_info ?? info)
    if (typeof row.title !== 'string' || !row.title.trim() || !identifier(row.id)) return []
    if (!mixed) checkOwner(info, user)
    return [
      {
        title: row.title,
        playlist: String(row.id),
        ...accountCard({ ...info, ...row }, { tracks: row.count_tracks ?? row.track_count ?? row.media_count })
      }
    ]
  })
  return {
    items,
    length: rows.length,
    total: Number.isSafeInteger(total) ? total : 0
  }
}

function checkOwner(entry: Row, user: string) {
  for (const owner of [
    entry.owner,
    entry.owner_info,
    obj(entry.base_info).owner,
    obj(entry.relation_info).owner
  ])
    if (obj(owner).id != null && String(obj(owner).id) !== user) throw Error('changed')
}

function hasMore(data: Row) {
  return data.has_more === true || data.has_more === 1 || data.has_more === '1'
}

function nextCursor(data: Row, current: string, previous: Set<string>) {
  const next = data.next_cursor
  const cursor = typeof next === 'string' || Number.isSafeInteger(next) ? String(next) : ''
  return cursor.length <= 2048 && cursor !== current && !previous.has(cursor) ? cursor : ''
}

const directoryParams = (cursor: string) => cursor ? new URLSearchParams({ count: '50', cursor }) : undefined

async function likedPlaylist(read: Read, client: AccountClient, user: string) {
  // The special playlist can follow ordinary playlists. Bound lookups for a single click.
  const previous = new Set<string>()
  let cursor = ''
  for (let page = 0; page < 5; page++) {
    const data = await read(client, 'me/playlist', undefined, directoryParams(cursor))
    const rows = rowsOf(data.playlists ?? data.playlist_list)
    const matches = rows.filter((row) => {
      const type = obj(row.base_info ?? row).type
      return type === 1 || type === '1'
    })
    if (matches.length > 1) throw Error('unavailable')
    if (matches.length) {
      checkOwner(matches[0], user)
      const id = obj(matches[0].base_info ?? matches[0]).id
      if (!identifier(id)) throw Error('changed')
      return String(id)
    }
    const next = nextCursor(data, cursor, previous)
    if (!rows.length || !hasMore(data) || !next) break
    previous.add(cursor)
    cursor = next
  }
  throw Error('unavailable')
}

type Progress = { page: number; cursor: string; previous: Set<string>; list?: string; read: number }
export function accountTracks(read: Read): ProviderAccount['feed'] {
  const sessions = new WeakMap<AbortSignal, Map<string, Progress>>()
  return async (client, user, feed, page, list) => {
    const catalog = feed === 'playlists' || feed === 'collection'
    if (!catalog && !['daily', 'familiar', 'playlist', 'likes'].includes(feed)) throw Error('unsupported')
    if (feed === 'playlist' ? !identifier(list) : !!list) throw Error('changed')
    const pages = sessions.get(client.signal) ?? new Map<string, Progress>()
    sessions.set(client.signal, pages)
    const key = user.id + ':' + (list ?? feed)
    if (page === 1) pages.delete(key)
    const state = pages.get(key) ?? {
      page: 1,
      cursor: '',
      read: 0,
      previous: new Set<string>()
    }
    if (state.page !== page) throw Error('changed')
    function advance(data: Row, length: number, requireCursor: boolean) {
      const cursor = requireCursor ? nextCursor(data, state.cursor, state.previous) : ''
      const more = hasMore(data) && length > 0 && (!requireCursor || !!cursor)
      pages.delete(key)
      if (more) {
        state.previous.add(state.cursor)
        pages.set(key, { ...state, cursor, page: page + 1, read: state.read + length })
        if (pages.size > 16) pages.delete(pages.keys().next().value!)
      }
      return more
    }
    if (catalog) {
      const mixed = feed === 'collection'
      const params = directoryParams(state.cursor)
      const data = await read(client, mixed ? 'me/collection/mixed' : 'me/playlist', undefined, params)
      const { items, length, total } = directory(data, mixed, user.id)
      const more = advance(data, length, true)
      const missing = length - items.length + (more ? 0 : Math.max(0, total - state.read - length))
      return { items, missing, more }
    }
    if (feed === 'likes') {
      list = page === 1 ? await likedPlaylist(read, client, user.id) : state.list
      if (!identifier(list)) throw Error('changed')
      state.list = list
    }
    const data = list
      ? await read(
          client,
          'playlist/detail',
          undefined,
          new URLSearchParams({ playlist_id: list, count: '30', cursor: state.cursor })
        )
      : await read(client, 'feed/song-tab', {
          count: 20,
          preference_mode: feed === 'familiar' ? 'familiar' : 'fresh',
          feed_mode: 'track',
          played_tracks: [],
          is_first_request: page === 1,
          is_did_first_request: page === 1,
          with_client_cache: false,
          full_media: true
        })
    if (list && String(obj(data.playlist).id ?? obj(obj(data.playlist).base_info).id) !== list)
      throw Error('changed')
    if (feed === 'likes') checkOwner(obj(data.playlist), user.id)
    if (list && !Array.isArray(data.media_resources)) throw Error('invalid')
    const raw = list ? rowsOf(data.media_resources) : undefined
    const { tracks, total } = raw ? { tracks: raw.flatMap(song), total: raw.length } : feedRows(data)
    // Keep intentional repeats in playlists. The shared list rejects repeated whole pages.
    const items = tracks.map((song) => ({ song }))
    const more = advance(data, items.length, !!list)
    return { items, missing: total - tracks.length, more }
  }
}
