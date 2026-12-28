import { accountCard, cardText } from '../../integrations/accountCards'
import {
  cardImage,
  playlistStats,
  type AccountClient,
  type AccountItem,
  type ProviderAccount,
  type Self,
  type FeedResult
} from '../../integrations/sourceAccount'
import { obj, rowsOf } from '../../media/remote'
import { completeSubscriptions } from './collections'
import { musicRpc } from '../../integrations/qqAccount'
import { qqNumber, verifyDiss } from '../../catalogue/qqTracks'
import { entityPlays } from '../../../shared/playCount'
import { qqPlaylistCover, qqSong } from '../../catalogue/catalogue'
import { supplement } from '../../catalogue/songFields'

// 资料不传入渲染进程。缺少数字 ID 时只允许已核实的所有者标识进入加密会话记录。
type Profile = { key?: string; created?: ReturnType<typeof playlistCard>[]; total?: number }
export const profiles = new WeakMap<Self, Profile>()

const homePages = new WeakMap<AbortSignal, Map<number, { count: number; seen: string[] }>>()
export function playlistCard(row: Record<string, unknown>, playlist: string, title: string) {
  return {
    playlist,
    title,
    ...accountCard(row),
    ...cardImage(qqPlaylistCover(row))
  }
}
// 资料和首页列表可能只有标题和歌单 ID，使用同一认证分区，每份响应先核验再合并。
export const completeCards: NonNullable<ProviderAccount['completeCards']> = async (client, user, feed, items) => {
  if (profiles.get(user)?.key) await completeSubscriptions(client, user, feed, items)
  if (!['playlists', 'collection', 'recommended', 'home'].includes(feed)) return
  const sparse = items.flatMap((item) => {
    if (!('playlist' in item) || !item.playlist || !qqNumber(item.playlist)) return []
    if (feed === 'playlists' && profiles.get(user)?.created?.some((row) => row === item))
      item.subtitle ||= user.name
    return !item.subtitle || item.trackCount == null || (!item.image && item.trackCount !== 0)
      ? [{ item, id: item.playlist }] : []
  })
  await supplement(sparse.slice(0, 4), client.signal, async ({ item, id }, signal) => {
    const data = await musicRpc(client, 'music.srfDissInfo.DissInfo', 'CgiGetDiss', {
      disstid: Number(id), onlysong: 0, song_begin: 0, song_num: 1, userinfo: true
    }, signal)
    const detail = verifyDiss(data, id)
    if (signal.aborted || String(detail.id ?? detail.tid ?? detail.disstid) !== id) return
    const card = accountCard(detail, { tracks: detail.songnum ?? data.total_song_num })
    item.trackCount ??= card.trackCount
    item.plays ??= entityPlays('QQ', 'playlist', detail)
    item.saves ??= card.saves
    item.published ??= card.published
    item.subtitle ||= card.subtitle
    item.description ||= card.description
    item.image ||= card.image ?? cardImage(detail.picurl2, qqPlaylistCover(detail)).image
    if (!item.image && item.trackCount !== 0) {
      const first = rowsOf(data.songlist)[0]
      if (first) item.image = cardImage(qqSong(first)[0]?.remote?.albumThumbUrl).image
    }
  })
}
export async function homeFeed(client: AccountClient, page: number): Promise<FeedResult> {
  let pages = homePages.get(client.signal)
  if (!pages || page === 1) homePages.set(client.signal, (pages = new Map([[1, { count: 0, seen: [] }]])))
  const state = pages.get(page)
  if (!state) throw Error('changed')
  const result = await musicRpc(client, 'music.recommend.RecommendFeed', 'get_recommend_feed', {
    page,
    direction: page === 1 ? 0 : 1,
    s_num: state.count,
    v_cache: state.seen
  })
  if (Number(result.retcode) || !Array.isArray(result.v_shelf)) throw Error('unavailable')
  const shelves = rowsOf(result.v_shelf)
  const seen = new Set(state.seen)
  const lists = new Map<string, AccountItem>()
  for (const shelf of shelves) {
    if (qqNumber(shelf.id)) seen.add(String(shelf.id))
    for (const niche of rowsOf(shelf.v_niche)) {
      for (const card of rowsOf(niche.v_card)) {
        if (
          Number(card.jumptype) === 10014 &&
          qqNumber(card.id) &&
          typeof card.title === 'string' &&
          card.title
        ) {
          const playlist = String(card.id)
          if (!lists.has(playlist))
            lists.set(playlist, {
              playlist,
              title: card.title,
              ...accountCard(card),
              ...cardImage(qqPlaylistCover(card)),
              ...playlistStats(card.song_cnt, card.cnt, card.subtitle)
            })
        }
      }
    }
  }
  const more = lists.size > 0 && seen.size > state.seen.length && page < 30
  if (more) pages.set(page + 1, { count: state.count + shelves.length, seen: [...seen] })
  return { items: [...lists.values()], more }
}

const positions = new WeakMap<AbortSignal, Map<number, number>>()
export async function recommendations(client: AccountClient, page: number): Promise<FeedResult> {
  let cursors = positions.get(client.signal)
  if (!cursors || page === 1) positions.set(client.signal, (cursors = new Map([[1, 0]])))
  const From = cursors.get(page)
  if (From === undefined) throw Error('changed')
  const data = await musicRpc(client, 'music.playlist.PlaylistSquare', 'GetRecommendFeed', {
    From,
    Size: 20
  })
  if (!Array.isArray(data.List)) throw Error('invalid')
  const items = rowsOf(data.List).flatMap((record) => {
    const playlist = obj(record.Playlist)
    const row = { ...playlist, ...obj(playlist.basic) }
    const title = cardText(row.title)
    return title && qqNumber(row.tid)
      ? [playlistCard(row, String(row.tid), title)]
      : []
  })
  const next = qqNumber(data.FromLimit)
  const more = !!items.length && Number(data.HasMore) === 1 && !!next && next !== From
  if (more) cursors.set(page + 1, next)
  return { items, missing: data.List.length - items.length, more }
}
