import type { AccountClient, Self } from '../../integrations/sourceAccount'
import { musicRpc } from '../../integrations/qqAccount'
import { qqNumber, verifyDiss } from '../../catalogue/qqTracks'
import { obj } from '../../media/remote'
import { writableOwner } from './collections'

type Owned = { tid: number; dirId: number; name: string }
const control = /[\p{Cc}]/u

// Bind the public tid to exactly one directory in the authenticated owner's
// fresh list. Neither a directory number nor an owner is accepted from IPC.
export function owned(rows: unknown[], user: Self) {
  const found = new Map<number, Owned>()
  if (!writableOwner(user)) return found
  const tids = new Set<number>()
  const dirs = new Map<number, number>()
  for (const raw of rows) {
    const row = obj(raw)
    const tid = qqNumber(row.tid)
    const dirId = qqNumber(row.dirId)
    if (!tid) continue
    const duplicate = tids.has(tid)
    tids.add(tid)
    if (duplicate) found.delete(tid)
    if (!dirId || dirId >= 200) continue
    const previous = dirs.get(dirId)
    if (previous) {
      found.delete(previous)
      continue
    }
    dirs.set(dirId, tid)
    if (duplicate || (row.dirType !== undefined && row.dirType !== 0) ||
      (row.uin !== undefined && String(row.uin) !== user.id) ||
      typeof row.dirName !== 'string' || !row.dirName.trim()) continue
    found.set(tid, { tid, dirId, name: row.dirName.trim() })
  }
  return found
}

async function list(client: AccountClient, user: Self) {
  if (!writableOwner(user)) throw Error('unsupported')
  const result = await musicRpc(client, 'music.musicasset.PlaylistBaseRead', 'GetPlaylistByUin', { uin: user.id })
  if (!Array.isArray(result.v_playlist)) throw Error('unavailable')
  return owned(result.v_playlist, user)
}

export async function createPlaylist(client: AccountClient, user: Self, name: string, beforeWrite: () => void) {
  if (!name || name !== name.trim() || [...name].length > 20 || control.test(name)) throw Error('unsupported')
  const current = await list(client, user)
  if ([...current.values()].some(row => row.name === name)) throw Error('unchanged')
  client.signal.throwIfAborted()
  beforeWrite()
  const reply = await musicRpc(client, 'music.musicasset.PlaylistBaseWrite', 'AddPlaylist', { dirName: name })
  const { tid, dirId } = obj(reply.result)
  const id = qqNumber(tid)
  if (reply.retCode !== 0 || !id || current.has(id) || !qqNumber(dirId)) throw Error('uncertain')
  const after = (await list(client, user)).get(id)
  if (!after || after.dirId !== qqNumber(dirId) || after.name !== name) throw Error('uncertain')
}

async function contains(client: AccountClient, user: Self, playlist: Owned, songId: number, key: string) {
  const seen = new Set<number>()
  let total: number | undefined
  do {
    const response = await musicRpc(client, 'music.srfDissInfo.DissInfo', 'CgiGetDiss', {
      disstid: playlist.tid, dirid: playlist.dirId, enc_host_uin: key, tag: true,
      song_begin: seen.size, song_num: 100, userinfo: true, orderlist: true
    })
    const info = verifyDiss(response, String(playlist.tid))
    const count = Number(response.total_song_num ?? info.songnum)
    const songs = response.songlist
    if (String(info.id ?? info.tid ?? info.disstid) !== String(playlist.tid) ||
      (info.dirid != null && Number(info.dirid) !== playlist.dirId) ||
      (info.uin != null && String(info.uin) !== user.id) ||
      (info.enc_host_uin != null && info.enc_host_uin !== key) ||
      !Number.isSafeInteger(count) || count < 0 || count > 10000 ||
      (total !== undefined && count !== total) || !Array.isArray(songs) ||
      seen.size + songs.length > count || (seen.size < count && !songs.length) ||
      [response.filtered_song, response.invalid_song, response.filter_song_num].some(v =>
        Array.isArray(v) ? v.length : Number(v) > 0)) throw Error('unavailable')
    total = count
    for (const raw of songs) {
      const row = obj(raw)
      const id = qqNumber(row.id ?? row.songid)
      if (!id || (row.songid != null && qqNumber(row.songid) !== id) || seen.has(id)) throw Error('unavailable')
      seen.add(id)
    }
    if (seen.has(songId)) return true
    if (seen.size < count && (songs.length < 100 || Number(response.hasmore) === 0)) throw Error('unavailable')
  } while (seen.size < total)
  return false
}

export async function changeMember(
  client: AccountClient, user: Self, key: string, tid: string, songId: number, add: boolean
) {
  const id = qqNumber(tid)
  if (!id || !qqNumber(songId) || !key) throw Error('unsupported')
  const playlist = (await list(client, user)).get(id)
  if (!playlist) throw Error('changed')
  const read = () => contains(client, user, playlist, songId, key)
  if (await read() === add) return
  client.signal.throwIfAborted()
  const reply = await musicRpc(client, 'music.musicasset.PlaylistDetailWrite', add ? 'AddSonglist' : 'DelSonglist', {
    dirId: playlist.dirId, v_songInfo: [{ songId, songType: 0 }]
  })
  const result = obj(reply.result)
  const matching = result.dirId === playlist.dirId && qqNumber(result.tid) === id
  const unchanged = result.dirId === 0 && (result.tid === '0' || result.tid === 0)
  if (reply.retCode !== 0 || (!matching && !unchanged) || (await read()) !== add) throw Error('uncertain')
}
