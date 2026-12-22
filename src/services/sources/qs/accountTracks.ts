import { cardImage, type AccountClient, type ProviderAccount } from '../../integrations/sourceAccount'
import { obj, rowsOf } from '../../media/remote'
import { decode } from './search'

type Row = Record<string, unknown>
type Read = (client: AccountClient, route: string, body?: Row, params?: URLSearchParams) => Promise<Row>
const identifier = (id: unknown) => /^[1-9]\d{0,23}$/.test(String(id))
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
    name: a.simple_display_name ?? obj(a.user_info).nickname ?? a.name ?? a.artistName ?? a.singerName
  }))
  const track = {
    ...raw,
    id,
    name,
    artists,
    album: raw.album ?? { name: raw.album_name },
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
  const raw = mixed ? data.mixed_collections : data.playlists
  const total = Number(data.total_num)
  const rows = raw === undefined && (data.total_num === 0 || data.total_num === '0') ? [] : raw
  if (!Array.isArray(rows)) throw Error('invalid')
  const items = rowsOf(rows).flatMap((entry) => {
    if (mixed && entry.item_type != null && entry.item_type !== 'playlist') return []
    const row = mixed ? obj(entry.playlist) : entry
    if (typeof row.title !== 'string' || !row.title.trim() || !identifier(row.id)) return []
    if (!mixed && obj(row.owner).id != null && String(obj(row.owner).id) !== user) throw Error('changed')
    return [
      {
        title: row.title,
        playlist: String(row.id),
        ...cardImage(
          row.cover_url,
          row.cover,
          obj(row.cover).url,
          Array.isArray(obj(row.cover).urls) ? (obj(row.cover).urls as unknown[])[0] : undefined
        )
      }
    ]
  })
  return {
    items,
    missing: Math.max(rows.length, Number.isSafeInteger(total) ? total : 0) - items.length,
    more: false
  }
}

type Progress = { page: number; cursor: string; previous: Set<string> }
export function accountTracks(read: Read): ProviderAccount['feed'] {
  const sessions = new WeakMap<AbortSignal, Map<string, Progress>>()
  return async (client, user, feed, page, list) => {
    if (feed === 'playlists' || feed === 'collection') {
      if (page !== 1) throw Error('changed')
      const mixed = feed === 'collection'
      return directory(await read(client, mixed ? 'me/collection/mixed' : 'me/playlist'), mixed, user.id)
    }
    if (feed !== 'daily' && feed !== 'playlist') throw Error('unsupported')
    if (feed === 'playlist' ? !identifier(list) : !!list) throw Error('changed')
    const pages = sessions.get(client.signal) ?? new Map<string, Progress>()
    sessions.set(client.signal, pages)
    const key = user.id + ':' + (list ?? 'daily')
    if (page === 1) pages.delete(key)
    const state = pages.get(key) ?? {
      page: 1,
      cursor: '',
      previous: new Set<string>()
    }
    if (state.page !== page) throw Error('changed')
    const data = list
      ? await read(
          client,
          'playlist/detail',
          undefined,
          new URLSearchParams({ playlist_id: list, count: '30', cursor: state.cursor })
        )
      : await read(client, 'feed/song-tab', {
          count: 20,
          preference_mode: 'fresh',
          feed_mode: 'track',
          played_tracks: [],
          is_first_request: page === 1,
          is_did_first_request: page === 1,
          with_client_cache: false,
          full_media: true
        })
    if (list && String(obj(data.playlist).id) !== list) throw Error('changed')
    if (list && !Array.isArray(data.media_resources)) throw Error('invalid')
    const raw = list ? rowsOf(data.media_resources) : undefined
    const { tracks, total } = raw ? { tracks: raw.flatMap(song), total: raw.length } : feedRows(data)
    // Keep intentional repeats in playlists. The shared list rejects repeated whole pages.
    const items = tracks.map((song) => ({ song }))
    const next = data.next_cursor
    const cursor = typeof next === 'string' || typeof next === 'number' ? String(next) : ''
    const continues = data.has_more === true || data.has_more === 1 || data.has_more === '1'
    const more =
      continues &&
      !!items.length &&
      (!list ||
        (!!cursor && cursor.length <= 2048 && cursor !== state.cursor && !state.previous.has(cursor)))
    pages.delete(key)
    if (more) {
      state.previous.add(state.cursor)
      state.cursor = cursor
      state.page++
      pages.set(key, state)
      if (pages.size > 16) pages.delete(pages.keys().next().value!)
    }
    return { items, missing: total - tracks.length, more }
  }
}
