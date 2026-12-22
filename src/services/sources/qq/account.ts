import {
  identity,
  type AccountClient,
  type ProviderAccount,
  type Self,
  type FeedResult
} from '../../integrations/sourceAccount'
import { obj, json, responseBytes, rowsOf } from '../../media/remote'
import { qqSong } from '../../catalogue/catalogue'

// QQ's opaque profile identifier is scoped to this verified user object. It is
// needed by the favorites RPCs, never passed to the renderer or stored on disk.
type Profile = { key?: string; created?: { title: string; id: string }[]; total?: number }
const profiles = new WeakMap<Self, Profile>()
const profileKey = (value: unknown) =>
  typeof value === 'string' && /^[\w+/=-]{4,160}$/.test(value) && !/^0+$/.test(value) ? value : undefined

export async function musicRpc(
  client: AccountClient,
  module: string,
  method: string,
  param: Record<string, unknown>
) {
  const res = await client.fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'POST',
    signal: client.signal,
    headers: { 'Content-Type': 'application/json', Referer: 'https://y.qq.com/' },
    body: JSON.stringify({ comm: { ct: 24, cv: 0 }, req: { module, method, param } })
  })
  const data = obj(json((await responseBytes(res)).toString('utf8')))
  const part = obj(data.req)
  if ([1000, 104400, 104401].some((code) => part.code === code || data.code === code))
    throw Error('expired')
  if (data.code !== 0 || part.code !== 0) throw Error('unavailable')
  return obj(part.data)
}
function tracks(list: unknown, total?: unknown, offset = 0): FeedResult {
  if (!Array.isArray(list)) throw Error('invalid')
  const items = rowsOf(list).flatMap((row) =>
    qqSong(obj(row.track ?? row.song ?? row)).map((song) => ({ song }))
  )
  return {
    items,
    missing: list.length - items.length,
    more: list.length > 0 && Number(total) > offset + list.length
  }
}
export const account: ProviderAccount = {
  feeds: ['fm', 'likes', 'playlists', 'collection', 'albums', 'videos'],
  async self(client) {
    // A public profile lookup (or a VIP flag) cannot authenticate a visitor.
    const data = await musicRpc(client, 'music.UserInfo.userInfoServer', 'GetLoginUserInfo', {})
    const user = obj(data.userinfo ?? data.userInfo ?? data.info ?? data)
    const id = user.uin ?? user.Uin ?? user.musicid ?? user.musicId
    const me = identity(id, user.nick ?? user.nickname ?? user.Nick ?? user.nickName)
    const key = profileKey(user.encrypt_uin ?? user.encryptUin ?? user.encUin)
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
    const encrypted = profileKey(creator.encrypt_uin)
    const numeric = identity(creator.uin, creator.nick)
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
        ? { id: 'QQ:' + encrypted, name: user.nick.trim().slice(0, 80) }
        : undefined)
    if (!host) throw Error('unavailable')
    const lists = obj(details.mydiss)
    const created = Array.isArray(lists.list)
      ? rowsOf(lists.list).map((row) => ({
          title: String(row.title ?? row.dissname ?? ''),
          id: String(row.dissid ?? row.id ?? '')
        }))
      : undefined
    profiles.set(host, { key: encrypted, created, total: Number(lists.num) })
    return host
  },
  async feed(client, user, feed, page, list) {
    const offset = (page - 1) * 30
    const profile = profiles.get(user)
    const owner = profile?.key
    if (feed === 'fm') {
      const data = await musicRpc(client, 'music.radioProxy.MbTrackRadioSvr', 'get_radio_track', {
        id: 99,
        num: 30
      })
      return tracks(data.tracks ?? data.songlist ?? data.vecTrack)
    }
    if (feed === 'playlists') {
      const raw = user.id.startsWith('QQ:')
        ? profile?.created
        : (
            await musicRpc(client, 'music.musicasset.PlaylistBaseRead', 'GetPlaylistByUin', {
              uin: user.id
            })
          ).v_playlist
      if (!Array.isArray(raw)) throw Error('unavailable')
      const rows = rowsOf(raw).slice(offset, offset + 30)
      const items = rows.flatMap((row) => {
        const title = String(row.dirName ?? row.title ?? row.name ?? row.dissname ?? '')
        const id = String(row.tid ?? row.disstid ?? row.dissid ?? row.id ?? '')
        return title && /^[1-9]\d+$/.test(id) ? [{ title, playlist: id }] : []
      })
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
      const items = rowsOf(raw).flatMap((record) => {
        const row = obj(record.playlist ?? record.album ?? record)
        const title = String(row.title ?? row.dirName ?? row.name ?? row.albumName ?? row.dissname ?? '')
        const id = String(row.tid ?? row.disstid ?? row.dissid ?? row.id ?? '')
        if (albums) return title ? [{ title }] : []
        return title && /^[1-9]\d+$/.test(id) ? [{ title, playlist: id }] : []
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
      const items = rowsOf(list).flatMap((row) => {
        const mv = obj(row.mv ?? row)
        const title = String(mv.name ?? mv.title ?? mv.mvname ?? '')
        return title ? [{ title }] : []
      })
      return {
        items,
        missing: list.length - items.length,
        more: list.length > 0 && (Number(data.hasmore) === 1 || Number(data.total) > offset + list.length)
      }
    }
    if (feed !== 'playlist' && feed !== 'likes') throw Error('unsupported')
    if (list && (!/^[1-9]\d+$/.test(list) || !Number.isSafeInteger(Number(list))))
      throw Error('unsupported')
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
    const returnedOwner = info.enc_host_uin ?? info.encrypt_uin ?? info.enc_uin
    const own =
      owner && returnedOwner != null
        ? returnedOwner === owner
        : String(info.uin ?? info.host_uin) === user.id
    if (list ? playlistId !== list : !own || (info.dirid != null && Number(info.dirid) !== 201))
      throw Error('changed')
    return tracks(data.songlist, data.total_song_num ?? info.songnum, offset)
  }
}
