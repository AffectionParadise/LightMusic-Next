import type { AccountClient } from './sourceAccount'
import { obj, json, responseBytes } from '../media/remote'

export function qqProfileKey(value: unknown) {
  return typeof value === 'string' && /^[\w+/=-]{4,160}\*{0,2}$/.test(value) && !/^0+$/.test(value)
    ? value
    : undefined
}

export async function musicRpc(
  client: AccountClient,
  module: string,
  method: string,
  param: Record<string, unknown>,
  signal = client.signal
) {
  const writing = module === 'music.globalComment.CommentWriteServer' ||
    (module === 'music.musicasset.PlaylistBaseWrite' && method === 'AddPlaylist') ||
    (module === 'music.musicasset.PlaylistDetailWrite' && ['AddSonglist', 'DelSonglist'].includes(method)) ||
    (module === 'music.musicasset.PlaylistFavWrite' && ['FavPlaylist', 'CancelFavPlaylist'].includes(method)) ||
    (module === 'music.musicasset.AlbumFavWrite' && ['FavAlbum', 'CancelFavAlbum'].includes(method)) ||
    (module === 'music.recommend.UserProfileSettingSvr' && method === 'SetUserProfile') ||
    (module === 'music.feedback.FeedbackBlack' && method === 'AddDislike')
  const csrf = writing ? await client.csrf() : ''
  if (writing && !/^\d+$/.test(csrf)) throw Error('unsupported')
  const login = module === 'music.login.LoginServer'
  const comm = {
    ct: login ? 23 : 24,
    cv: 0,
    ...(login && method === 'Login' ? { tmeLoginType: 6 } : {}),
    ...(csrf
      ? { g_tk: Number(csrf), g_tk_new_20200303: Number(csrf), platform: 'yqq.json', format: 'json' }
      : {})
  }
  const res = await client.fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Referer: 'https://y.qq.com/' },
    body: JSON.stringify({ comm, req: { module, method, param } })
  })
  const data = obj(json((await responseBytes(res)).toString('utf8')))
  const part = obj(data.req)
  if (
    (method === 'GetLoginUserInfo' ? [1000, 104400, 104401] : [1000, 104401]).some(
      (code) => part.code === code || data.code === code
    )
  )
    throw Error('expired')
  if (data.code !== 0 || part.code !== 0) throw Error('unavailable')
  const result = obj(part.data)
  if (Number(result.code) || Number(result.subcode) || Number(result.sac_forbid)) throw Error('unavailable')
  return result
}

type Location = { id: string; page: number; hot: boolean; cursor?: string }
const pages = new WeakMap<AbortSignal, Map<string, Location>>()
export function rememberComment(client: AccountClient, key: string, where: Location) {
  let seen = pages.get(client.signal)
  if (!seen) pages.set(client.signal, (seen = new Map()))
  seen.delete(key)
  if (seen.size >= 500) seen.delete(seen.keys().next().value!)
  seen.set(key, where)
}
export function commentLocation(client: AccountClient, key: string, id: string) {
  const location = pages.get(client.signal)?.get(key)
  if (!location || location.id !== id) throw Error('changed')
  return location
}
