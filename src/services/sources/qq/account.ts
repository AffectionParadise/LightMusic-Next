import { accountCard, cardText } from '../../integrations/accountCards'
import {
  accountAvatar,
  cardImage,
  playlistStats,
  identity,
  type AccountClient,
  type AccountItem,
  type ProviderAccount,
  type Self,
  type FeedResult
} from '../../integrations/sourceAccount'
import { obj, json, responseBytes, rowsOf } from '../../media/remote'
import { qqVideoRow } from '../../catalogue/qqArtist'
import { qqCommentPage } from '../../catalogue/comments'
import { completeSubscriptions, subscribe, writableOwner } from './collections'
import { owned, createPlaylist, changeMember } from './owned'
import { musicPreferences } from './preferences'
import { commentLocation, musicRpc, qqProfileKey } from '../../integrations/qqAccount'
import { qqChallenge, verifyQQOwner } from './qr'
import { qqCloud, qqDaily, qqRadio, qqRank } from './personal'
import { qqKey, qqNumber, verifyDiss, verifyTrack } from '../../catalogue/qqTracks'
import { entityPlays } from '../../../shared/playCount'
import { qqCover, qqPlaylistCover, qqSong } from '../../catalogue/catalogue'
import { songFields, supplement } from '../../catalogue/songFields'

// Keep profile data out of the renderer. Only the verified owner identifier
// can enter the encrypted session record when no numeric ID is available.
type Profile = { key?: string; created?: ReturnType<typeof playlistCard>[]; total?: number }
const profiles = new WeakMap<Self, Profile>()

const filters = {
  dislikedArtists: [2, 'Singers', 'SingersLastid'],
  dislikedSongs: [3, 'Songs', 'SongLastid'],
  dislikedStyles: [4, 'Styles', 'StyleLastid']
} as const
type FilterCursor = { page: number; last: string; seen: Set<string> }
const filterPages = new WeakMap<AbortSignal, Map<string, FilterCursor>>()

async function dislikes(client: AccountClient, user: Self, feed: keyof typeof filters, page: number) {
  const [cmd, field, cursor] = filters[feed]
  const pages = filterPages.get(client.signal) ?? new Map<string, FilterCursor>()
  filterPages.set(client.signal, pages)
  const key = user.id + ':' + feed
  if (page === 1) pages.delete(key)
  const state = pages.get(key)
  if (page > 1 && state?.page !== page) throw Error('changed')
  const data = await musicRpc(client, 'music.feedback.FeedbackBlack', 'GetDislikeList', {
    Cmd: cmd, Page: page, ...(state && { [cursor]: state.last })
  })
  // Page is not a reliable echo of the requested page. Follow the provider's per-kind ID cursor.
  if (data.Retcode !== 0) throw Error('unavailable')
  const rows = data[field]
  if (!Array.isArray(rows)) throw Error('invalid')
  const items = rowsOf(rows).flatMap((row) => {
    const title = cardText(row.Name)
    return title ? [{ title, ...cardImage(row.Img) }] : []
  })
  const id = obj(rows.at(-1)).ID
  const seen = state?.seen ?? new Set<string>()
  const last = typeof id === 'string' || Number.isSafeInteger(id) ? String(id) : ''
  const more = /^[1-9]\d{0,23}$/.test(last) && !seen.has(last)
  if (more) pages.set(key, { page: page + 1, last, seen: seen.add(last) })
  else pages.delete(key)
  return { items, missing: rows.length - items.length, more }
}

function tracks(list: unknown, total?: unknown, offset = 0): FeedResult {
  if (!Array.isArray(list)) throw Error('invalid')
  const items = rowsOf(list).flatMap((row) =>
    songFields(qqSong(obj(row.track ?? row.song ?? row)), row).map((song) => ({ song }))
  )
  return {
    items,
    missing: list.length - items.length,
    more: list.length > 0 && Number(total) > offset + list.length
  }
}
async function library(client: AccountClient, user: Self, offset: number, list?: string) {
  const owner = profiles.get(user)?.key
  if (list && (!/^[1-9]\d+$/.test(list) || !Number.isSafeInteger(Number(list)))) throw Error('unsupported')
  const data = await musicRpc(client, 'music.srfDissInfo.DissInfo', 'CgiGetDiss', {
    ...(list
      ? { disstid: Number(list) }
      : { dirid: 201, disstid: 0, ...(owner ? { enc_host_uin: owner } : { host_uin: user.id }) }),
    tag: true,
    orderlist: true,
    song_begin: offset,
    song_num: 30,
    userinfo: true
  })
  const info = obj(data.dirinfo)
  const playlistId = String(info.id ?? info.tid ?? info.disstid)
  if (list) verifyDiss(data, list)
  const returnedOwner = info.enc_host_uin ?? info.encrypt_uin ?? info.enc_uin
  const own =
    owner && returnedOwner != null ? returnedOwner === owner : String(info.uin ?? info.host_uin) === user.id
  if (list ? playlistId !== list : !own || (info.dirid != null && Number(info.dirid) !== 201))
    throw Error('changed')

  return { data, total: Number(data.total_song_num ?? info.songnum) }
}

async function lookup(client: AccountClient, id: string) {
  const data = await musicRpc(client, 'music.pf_song_detail_svr', 'get_song_detail_yqq', qqKey(id))
  const track = verifyTrack(obj(data.track_info), id)
  if (!qqNumber(track.id) || typeof track.mid !== 'string' || !/^\w[\w-]{0,63}$/.test(track.mid))
    throw Error('changed')
  return track
}

async function readLikes(client: AccountClient, user: Self) {
  const found = new Set<string>()
  let expected: number | undefined
  do {
    const { data, total } = await library(client, user, found.size)
    const rows = rowsOf(data.songlist)
    if (
      !Array.isArray(data.songlist) ||
      !Number.isSafeInteger(total) ||
      total < 0 ||
      total > 50000 ||
      (expected !== undefined && total !== expected) ||
      (!rows.length && found.size < total) ||
      rows.length !== data.songlist.length ||
      found.size + rows.length > total ||
      [data.invalid_song, data.filtered_song, data.filter_song_num].some((v) =>
        Array.isArray(v) ? v.length : Number(v) > 0
      )
    )
      throw Error('unavailable')
    expected = total
    for (const row of rows) {
      const mid = obj(row.track ?? row.song ?? row).mid
      if (typeof mid !== 'string' || !/^\w[\w-]{0,63}$/.test(mid) || found.has(mid)) throw Error('changed')
      found.add(mid)
    }
  } while (found.size < expected)
  return [...found]
}

const homePages = new WeakMap<AbortSignal, Map<number, { count: number; seen: string[] }>>()
function playlistCard(row: Record<string, unknown>, playlist: string, title: string) {
  return {
    playlist,
    title,
    ...accountCard(row),
    ...cardImage(qqPlaylistCover(row))
  }
}
// The profile and home shelf may carry just a title and a playlist ID.
// Use the same authenticated partition and bind every response before merging.
const completeCards: NonNullable<ProviderAccount['completeCards']> = async (client, user, feed, items) => {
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
async function homeFeed(client: AccountClient, page: number): Promise<FeedResult> {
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
async function recommendations(client: AccountClient, page: number): Promise<FeedResult> {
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

export const account: ProviderAccount = {
  challenge: qqChallenge,
  musicPreferences,
  subscribe,
  canEditPlaylists: user => writableOwner(user) && !!profiles.get(user)?.key,
  createPlaylist,
  async member(client, user, list, song, add) {
    const key = profiles.get(user)?.key
    if (!key || !writableOwner(user)) throw Error('unsupported')
    const track = await lookup(client, song)
    if (track.type !== 0 || (track.mid !== song && String(track.id) !== song)) throw Error('unsupported')
    await changeMember(client, user, key, list, Number(track.id), add)
  },
  completeCards,
  feeds: [
    'fm',
    'daily',
    'dailyHistory',
    'week',
    'yearRank',
    'cloud',
    'membership',
    'dislikedSongs',
    'dislikedArtists',
    'dislikedStyles',
    'radar',
    'newSongs',
    'friends',
    'home',
    'recommended',
    'likes',
    'playlists',
    'collection',
    'albums',
    'videos',
    'artists',
    'following',
    'followers'
  ],
  async comment(client, user, action) {
    if (action.kind && action.kind !== 'song') throw Error('unsupported')
    const id = String((await lookup(client, action.song)).id)
    const key = action.comment
    const read = async () => {
      if (!key) throw Error('unsupported')
      const { page, hot, cursor } = commentLocation(client, key, id)
      const result = await qqCommentPage(id, page, hot, client.signal, cursor, client)
      const row = result.threads.find((t) => t.id === key)
      if (!row) throw Error('changed')
      return row
    }
    const current = key ? await read() : undefined
    if (action.action === 'like' || action.action === 'unlike') {
      if (!key || current?.likedByMe === undefined) throw Error('unsupported')
      const like = action.action === 'like'
      if (current.likedByMe === like) return
      const csrf = await client.csrf()
      if (!csrf) throw Error('unsupported')
      const query = new URLSearchParams({
        g_tk: csrf,
        ...(/^\d+$/.test(user.id) ? { loginUin: user.id } : {}),
        format: 'json',
        inCharset: 'utf8',
        outCharset: 'GB2312',
        cmd: like ? '1' : '2',
        reqtype: '2',
        commentid: key
      })
      const res = await client.fetch(
        'https://c.y.qq.com/base/fcgi-bin/fcg_global_comment_praise_h5.fcg?' + query,
        { signal: client.signal, headers: { Referer: 'https://y.qq.com/' } }
      )
      const result = obj(json((await responseBytes(res)).toString('utf8')))
      if (result.code !== 0 || Number(result.subcode) || (await read()).likedByMe !== like)
        throw Error('uncertain')
      return
    }
    const removing = action.action === 'delete'
    if (removing && !current?.mine) throw Error('unsupported')
    const data = await musicRpc(
      client,
      'music.globalComment.CommentWriteServer',
      removing ? 'DelComment' : 'AddComment',
      removing
        ? { CommentId: key }
        : { BizType: 1, BizId: id, Content: action.content, ...(key ? { RepliedCmId: key } : {}) }
    )
    if (data.SubCode !== 0 || (!removing && !data.AddedCmId)) throw Error('uncertain')
  },
  likes: readLikes,
  async liked(client, user, id) {
    const mid = /^\d+$/.test(id) ? String((await lookup(client, id)).mid) : id
    return (await readLikes(client, user)).includes(mid)
  },
  async resolve(client, ids) {
    if (!ids.length) return []
    const data = await musicRpc(client, 'music.trackInfo.UniformRuleCtrl', 'CgiGetTrackInfo', {
      ctx: 0,
      client: 1,
      mids: ids,
      types: ids.map(() => 0),
      modify_stamp: ids.map(() => 0)
    })
    if (!Array.isArray(data.tracks)) throw Error('invalid')
    const found = new Map(
      rowsOf(data.tracks)
        .filter((t) => qqNumber(t.id))
        .map((t) => [t.mid, t])
    )
    return ids.flatMap((id) => (found.has(id) ? qqSong(found.get(id)!) : []))
  },
  async like(client, id, _value, user) {
    // The Web RPC for directory 201 returned business code 80105 even with
    // retCode=0. Only use the official UI, then verify owner and membership.
    if (!client.confirmFavorite) throw Error('unsupported')
    const track = await lookup(client, id)
    await client.confirmFavorite(String(track.mid))
    const current = await account.self(client)
    if (current?.id !== user.id) throw Error('expired')
  },
  async self(client) {
    // A public profile lookup (or a VIP flag) cannot authenticate a visitor.
    const data = await musicRpc(client, 'music.UserInfo.userInfoServer', 'GetLoginUserInfo', {})
    const user = obj(data.userinfo ?? data.userInfo ?? data.info ?? data)
    const id = user.uin ?? user.Uin ?? user.musicid ?? user.musicId
    const avatar = accountAvatar(
      user.headurl,
      user.headUrl,
      user.headpic,
      user.headPic,
      user.avatarurl,
      user.avatarUrl,
      user.avatar,
      user.logo,
      user.picurl,
      user.pic
    )
    const me = identity(id, user.nick ?? user.nickname ?? user.Nick ?? user.nickName, avatar)
    if (me) verifyQQOwner(client, me.id)
    const key = qqProfileKey(user.encrypt_uin ?? user.encryptUin ?? user.encUin)
    if (user.retCode != null && user.retCode !== 0) throw Error('unavailable')
    if (me && key) profiles.set(me, { key })
    if (!data.info || (key && me)) return me
    // This request has no caller-supplied user selector. Only use the host's
    // own profile after GetLoginUserInfo succeeds in the same session.
    const response = await client.fetch(
      'https://c6.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg?format=json&inCharset=utf-8&outCharset=utf-8&notice=0&cid=205360838&needNewCode=0&hostUin=0&reqfrom=1',
      { signal: client.signal, headers: { Referer: 'https://y.qq.com/' } }
    )
    const profile = obj(json((await responseBytes(response)).toString('utf8')))
    if (profile.code === 1000) throw Error('expired')
    const details = obj(profile.data)
    const creator = obj(details.creator)
    const encrypted = qqProfileKey(creator.encrypt_uin)
    const portrait =
      accountAvatar(creator.headpic, creator.headurl, creator.avatar, creator.pic, creator.logo) ?? avatar
    const numeric = identity(creator.uin, creator.nick, portrait)
    if (
      profile.code !== 0 ||
      ![true, 1, '1'].includes(creator.ishost as boolean | string | number) ||
      (me && numeric && numeric.id !== me.id) ||
      (key && encrypted !== key)
    )
      throw Error('changed')
    const host =
      numeric ??
      (encrypted && typeof user.nick === 'string' && user.nick.trim()
        ? { id: 'QQ:' + encrypted, name: user.nick.trim().slice(0, 80), avatar: portrait }
        : undefined)
    if (!host) throw Error('unavailable')
    // A verified web profile can expose only an opaque encrypt_uin. Keep that
    // stable owner for restoration. Compare mobile IDs only with numeric IDs.
    if (numeric) verifyQQOwner(client, numeric.id)
    const lists = obj(details.mydiss)
    const created = Array.isArray(lists.list)
      ? rowsOf(lists.list).map((row) => playlistCard(row,
          String(row.dissid ?? row.id ?? ''), cardText(row.title, row.dissname, row.dirName, row.name) ?? ''
        ))
      : undefined
    profiles.set(host, { key: encrypted, created, total: Number(lists.num) })
    return host
  },
  async dislike(client, _feed, mid) {
    const id = String((await lookup(client, mid)).id)
    const result = await musicRpc(client, 'music.feedback.FeedbackBlack', 'AddDislike', { Songs: [{ ID: id }] })
    if (result.Retcode !== 0) throw Error('uncertain')
    const data = await musicRpc(client, 'music.feedback.FeedbackBlack', 'GetDislikeList', { Cmd: 3, Page: 1 })
      .catch(() => { throw Error('uncertain') })
    if (data.Retcode !== 0 || !rowsOf(data.Songs).some(item => String(item.ID) === id)) throw Error('uncertain')
  },
  async feed(client, user, feed, page, list) {
    const offset = (page - 1) * 30
    if (feed === 'daily') return qqDaily(client, tracks)
    if (feed === 'dailyHistory') return qqDaily(client, tracks, page - 1, list)
    if (feed === 'week' || feed === 'yearRank') return qqRank(client, tracks, feed === 'yearRank')
    if (feed === 'cloud') return qqCloud(client, user, page, tracks)
    const profile = profiles.get(user)
    const owner = profile?.key
    if (feed === 'membership') {
      const data = await musicRpc(client, 'VipLogin.VipLoginInter', 'vip_login_base', {})
      const info = obj(data.identity)
      if (info.vip !== 0 && info.vip !== 1) throw Error('invalid')
      const title = data.svip === 1 ? 'SVIP' : info.HugeVip === 1 || info.vip === 1 ? 'VIP' : '普通用户'
      const level = Number(info.level)
      const subtitle = title !== '普通用户' && Number.isSafeInteger(level) && level > 0 ? 'Lv.' + level : undefined
      return { items: [{ title, subtitle }], more: false }
    }
    if (feed === 'dislikedSongs' || feed === 'dislikedArtists' || feed === 'dislikedStyles')
      return dislikes(client, user, feed, page)
    if (feed === 'home') return homeFeed(client, page)
    if (feed === 'newSongs') {
      const data = await musicRpc(client, 'newsong.NewSongServer', 'get_new_song_info', { type: 5 })
      return tracks(data.songlist)
    }
    if (feed === 'friends') {
      const data = await musicRpc(client, 'music.homepage.Friendship', 'GetFriendList', {
        Page: page - 1,
        PageSize: 30
      })
      if (!Array.isArray(data.Friends)) throw Error('invalid')
      const items = rowsOf(data.Friends).flatMap((row) =>
        typeof row.UserName === 'string' && row.UserName.trim()
          ? [{ title: row.UserName, ...accountCard(row, { people: true }) }]
          : []
      )
      return {
        items,
        missing: data.Friends.length - items.length,
        more: !!items.length && Number(data.HasMore) === 1
      }
    }
    if (feed === 'recommended') return recommendations(client, page)
    if (feed === 'radar') {
      if (page > 100) throw Error('limit')
      const data = await musicRpc(client, 'music.recommend.TrackRelationServer', 'GetRadarSong', {
        Page: page,
        ReqType: 0,
        FavSongs: [],
        EntranceSongs: []
      })
      if (data.VecSongs === null) return tracks([])
      if (!Array.isArray(data.VecSongs)) throw Error('invalid')
      const result = tracks(data.VecSongs.map((row) => obj(row).Track))
      return { ...result, more: page < 100 && !!result.items.length && Number(data.HasMore) === 1 }
    }
    if (feed === 'artists' || feed === 'following' || feed === 'followers') {
      if (!owner) throw Error('unavailable')
      const method = {
        artists: 'GetFollowSingerList',
        following: 'GetFollowUserList',
        followers: 'GetFansList'
      }[feed]
      const data = await musicRpc(client, 'music.concern.RelationList', method, {
        HostUin: owner,
        From: offset,
        Size: 30
      })
      if (Number(data.LockFlag) || !Array.isArray(data.List)) throw Error('unavailable')
      const items = rowsOf(data.List).flatMap((t) =>
        typeof t.Name === 'string' && t.Name
          ? [
              {
                title: t.Name,
                ...accountCard(t, { people: true }),
                ...(feed === 'artists' && typeof (t.SingerMid ?? t.Mid) === 'string'
                  ? { entity: { kind: 'artistId' as const, id: String(t.SingerMid ?? t.Mid) } }
                  : {})
              }
            ]
          : []
      )
      return {
        items,
        missing: data.List.length - items.length,
        more: !!items.length && Number(data.HasMore) === 1
      }
    }
    if (feed === 'fm') return qqRadio(client, tracks, list)
    if (feed === 'playlists') {
      const raw = user.id.startsWith('QQ:')
        ? profile?.created
        : (
            await musicRpc(client, 'music.musicasset.PlaylistBaseRead', 'GetPlaylistByUin', {
              uin: user.id
            })
          ).v_playlist
      if (!Array.isArray(raw)) throw Error('unavailable')
      const part = raw.slice(offset, offset + 30)
      const editable = owner && writableOwner(user) ? owned(raw, user) : undefined
      const rows = profile?.created && raw === profile.created
        ? profile.created.slice(offset, offset + 30)
        : rowsOf(part).map((row) => ({
          ...playlistCard(row, String(row.tid ?? row.disstid ?? row.dissid ?? row.id ?? ''),
            cardText(row.dirName, row.title, row.name, row.dissname) ?? ''),
          ...(qqNumber(row.tid) && editable?.has(Number(row.tid)) && { editable: true })
        }))
      const items = rows.filter((row) => row.title && /^[1-9]\d+$/.test(row.playlist))
      const more = offset + 30 < raw.length
      const omitted =
        !more && Number.isSafeInteger(profile?.total) ? Math.max(0, Number(profile?.total) - raw.length) : 0
      return { items, missing: rows.length - items.length + omitted, more }
    }
    if (feed === 'collection' || feed === 'albums') {
      if (!owner) throw Error('unavailable')
      const albums = feed === 'albums'
      const data = await musicRpc(
        client,
        albums ? 'music.musicasset.AlbumFavRead' : 'music.musicasset.PlaylistFavRead',
        albums ? 'CgiGetAlbumFavInfo' : 'CgiGetPlaylistFavInfo',
        { [albums ? 'euin' : 'uin']: owner, offset, size: 30 }
      )
      if (data.hide === true || data.hide === 1) throw Error('unavailable')
      const raw =
        data.v_list ??
        (albums
          ? (data.v_album ?? data.albumlist ?? data.albumList ?? data.list)
          : (data.v_playlist ?? data.playlist ?? data.list))
      if (!Array.isArray(raw)) throw Error('invalid')
      const items = rowsOf(raw).flatMap<AccountItem>((record) => {
        const row = { ...record, ...obj(record.playlist ?? record.album) }
        const title = cardText(row.title, row.dirName, row.name, row.albumName, row.dissname)
        const id = String(row.tid ?? row.disstid ?? row.dissid ?? row.id ?? '')
        const image = accountCard(row)
        if (albums) {
          const albumMid = row.albumMid ?? row.albummid ?? row.mid
          const mid = albumMid ?? row.albumId ?? row.id
          return title
            ? [
                {
                  title,
                  ...image,
                  ...(!image.image && typeof albumMid === 'string' && /^[a-zA-Z0-9]{14}$/.test(albumMid) &&
                    cardImage(qqCover(albumMid))),
                  ...(writableOwner(user) && typeof albumMid === 'string' && /^[a-zA-Z0-9]{14}$/.test(albumMid) &&
                    { target: { kind: 'albums' as const, id: albumMid } }),
                  ...(mid ? { entity: { kind: 'albumId' as const, id: String(mid) } } : {})
                }
              ]
            : []
        }
        return title && /^[1-9]\d+$/.test(id) ? [playlistCard(row, id, title)] : []
      })
      const failed = albums ? data.v_failAlbumId : data.v_failTids
      return {
        items,
        missing: raw.length - items.length + (Array.isArray(failed) ? failed.length : 0),
        more:
          raw.length > 0 &&
          (Number(data.hasmore) === 1 || Number(data.total ?? data.totalNum) > offset + raw.length)
      }
    }
    if (feed === 'videos') {
      const data = await musicRpc(client, 'music.musicasset.MVFavRead', 'getMyFavMV_v2', {
        ...(owner ? { encuin: owner } : {}),
        pagesize: 30,
        num: page - 1
      })
      const list = data.list ?? data.v_mv ?? data.mvlist ?? data.vecMV
      if (!Array.isArray(list)) throw Error('invalid')
      const items = rowsOf(list).flatMap<AccountItem>((row) => {
        const mv = obj(row.mv ?? row)
        const title = cardText(mv.name, mv.title, mv.mvname)
        const vid = mv.vid ?? mv.v_id
        if (typeof vid === 'string' && /^[a-z0-9]{8,20}$/i.test(vid) && title)
          return qqVideoRow({ ...mv, title, vid, picurl: mv.picurl ?? mv.cover ?? mv.picUrl }).map((song) => ({ song }))
        return title ? [{ title, ...accountCard(mv, { video: true }) }] : []
      })
      return {
        items,
        missing: list.length - items.length,
        more: list.length > 0 && (Number(data.hasmore) === 1 || Number(data.total) > offset + list.length)
      }
    }
    if (feed !== 'playlist' && feed !== 'likes') throw Error('unsupported')
    const { data, total } = await library(client, user, offset, list)
    const result = tracks(data.songlist, total, offset)
    const rows = (data.songlist as unknown[]).length
    const omitted = Math.max(rowsOf(data.invalid_song).length + rowsOf(data.filtered_song).length,
      Number.isSafeInteger(data.filter_song_num) ? Number(data.filter_song_num) : 0)
    const more = rows > 0 && (data.hasmore == null ? result.more : Number(data.hasmore) === 1)
    const gap = !more && Number.isSafeInteger(total) ? Math.max(0, total - offset - rows) : 0
    return { ...result, more, missing: (result.missing ?? 0) + Math.max(omitted, gap) }
  }
}
