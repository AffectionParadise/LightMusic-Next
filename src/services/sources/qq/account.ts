import {
  identity,
  type AccountClient,
  type ProviderAccount,
  type FeedResult
} from '../../integrations/sourceAccount'
import { obj, json, responseBytes, rowsOf } from '../../media/remote'
import { qqSong } from '../../catalogue/catalogue'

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
  if (part.code === 1000 || data.code === 1000) throw Error('expired')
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
  feeds: ['fm', 'likes', 'playlists', 'videos'],
  async self(client) {
    // A public profile lookup (or a VIP flag) cannot authenticate a visitor.
    const data = await musicRpc(client, 'music.UserInfo.userInfoServer', 'GetLoginUserInfo', {})
    const user = obj(data.userinfo ?? data.userInfo ?? data)
    return identity(user.uin ?? user.Uin, user.nick ?? user.nickname ?? user.Nick)
  },
  async feed(client, user, feed, page, list) {
    const offset = (page - 1) * 30
    if (feed === 'fm') {
      const data = await musicRpc(client, 'music.radioProxy.MbTrackRadioSvr', 'get_radio_track', {
        id: 99,
        num: 30
      })
      return tracks(data.tracks ?? data.songlist ?? data.vecTrack)
    }
    if (feed === 'playlists') {
      const data = await musicRpc(client, 'music.musicasset.PlaylistBaseRead', 'GetPlaylistByUin', {
        uin: user.id
      })
      if (!Array.isArray(data.v_playlist)) throw Error('invalid')
      const rows = rowsOf(data.v_playlist)
      const items = rows.flatMap((row) => {
        const title = String(row.dirName ?? row.title ?? row.name ?? '')
        const id = String(row.tid ?? row.disstid ?? '')
        return title && /^[1-9]\d+$/.test(id) ? [{ title, playlist: id }] : []
      })
      return { items, missing: rows.length - items.length, more: false }
    }
    if (feed === 'videos') {
      const data = await musicRpc(client, 'music.musicasset.MVFavRead', 'getMyFavMV_v2', {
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
      return { items, more: list.length > 0 && Number(data.total) > offset + list.length }
    }
    if (feed !== 'playlist' && feed !== 'likes') throw Error('unsupported')
    if (list && !Number.isSafeInteger(Number(list))) throw Error('unsupported')
    const data = await musicRpc(client, 'music.srfDissInfo.DissInfo', 'CgiGetDiss', {
      ...(list ? { disstid: Number(list) } : { dirid: 201, disstid: 0, host_uin: user.id }),
      song_begin: offset,
      song_num: 30,
      userinfo: true
    })
    const info = obj(data.dirinfo)
    if (
      list
        ? String(info.id ?? info.tid ?? info.disstid) !== list
        : String(info.uin ?? info.host_uin) !== user.id
    )
      throw Error('changed')
    return tracks(data.songlist, data.total_song_num ?? info.songnum, offset)
  }
}
