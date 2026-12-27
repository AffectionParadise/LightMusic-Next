import type { AccountClient, ProviderAccount, Self } from '../../integrations/sourceAccount'
import { qqNumber } from '../../catalogue/qqTracks'
import { musicRpc } from '../../integrations/qqAccount'
import { obj } from '../../media/remote'

// Only an exact ID from the verified profile can address an account write.
// QQ:<encrypted profile> is sufficient for some reads, never for this path.
export function writableOwner(user: Self) {
  return /^[1-9]\d{0,18}$/.test(user.id)
}
const albumMid = (id: string) => /^[A-Za-z0-9]{14}$/.test(id)

async function fans(client: AccountClient, user: Self, album: boolean, ids: string[]) {
  if (!writableOwner(user) || !ids.length || ids.length > 100 ||
    ids.some(id => album ? !albumMid(id) : !qqNumber(id))) throw Error('unsupported')
  const status = album
    ? await musicRpc(client, 'music.musicasset.AlbumFavRead', 'IsAlbumFan', {
        uin: qqNumber(user.id) ?? user.id, v_albumMid: ids
      })
    : await musicRpc(client, 'music.musicasset.PlaylistFavRead', 'IsPlaylistFan', { v_tid: ids.map(Number) })
  return obj(status.m_fan)
}

export const completeSubscriptions: NonNullable<ProviderAccount['completeCards']> = async (client, user, feed, items) => {
  if (!writableOwner(user) || !['collection', 'albums', 'recommended', 'home'].includes(feed)) return
  const album = feed === 'albums'
  const targets = items.flatMap(item => {
    if ('song' in item) return []
    if (album) {
      const id = item.target?.kind === 'albums' && item.target.id
      return id && albumMid(id) ? [{ item, id }] : []
    }
    return item.playlist && qqNumber(item.playlist) ? [{ item, id: item.playlist }] : []
  })
  const ids = [...new Set(targets.map(t => t.id))]
  if (!ids.length) return
  let flags: Record<string, unknown>
  try {
    flags = await fans(client, user, album, ids)
  } catch (e) {
    if (client.signal.aborted || (e instanceof Error && e.message === 'expired')) throw e
    return // A missing optional status must not hide the underlying cards.
  }
  for (const { item, id } of targets) {
    const flag = flags[id]
    if (typeof flag !== 'boolean') continue
    item.subscription = flag
  }
}

export const subscribe: NonNullable<ProviderAccount['subscribe']> = async (client, user, target, value) => {
  if (typeof target !== 'string' && target.kind !== 'albums') throw Error('unsupported')
  const album = typeof target !== 'string'
  const id = typeof target === 'string' ? target : target.id
  const read = async () => (await fans(client, user, album, [id]))[id]
  const current = await read()
  if (current === value) return
  if (current !== !value) throw Error('unavailable')
  client.signal.throwIfAborted()
  const result = album
    ? await musicRpc(client, 'music.musicasset.AlbumFavWrite', value ? 'FavAlbum' : 'CancelFavAlbum', {
        uin: user.id, v_albumMid: [id]
      })
    : await musicRpc(client, 'music.musicasset.PlaylistFavWrite', value ? 'FavPlaylist' : 'CancelFavPlaylist', {
        uin: user.id, v_playlistId: [Number(id)]
      })
  const failed = album ? [result.v_failedAlbumId, result.v_failedAlbumMid] : [result.v_failedPlaylistId]
  if (result.result !== 0 || failed.some(row => !Array.isArray(row) || row.length) || (await read()) !== value)
    throw Error('uncertain')
}
