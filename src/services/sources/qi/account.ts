import { validPlaylistId } from '../../../shared/playlist'
import { offFlag } from '../../../shared/access'
import { accountJson, websiteOwner } from '../../integrations/websiteAccount'
import type { AccountClient, AccountItem, ProviderAccount } from '../../integrations/sourceAccount'
import { qiCards } from '../../catalogue/qiCards'
import { resultCount } from '../../catalogue/catalogue'
import { obj, rowsOf } from '../../media/remote'
import { qiTrack } from './tracks'
import { browse } from './browse'

const base = 'https://music.91q.com/'
async function read(client: AccountClient, path: string) {
  const reply = await accountJson(client, base + 'v1/' + path, base)
  if (Number(reply.errno) === 23001) throw Error('expired')
  if (reply.state !== true || Number(reply.errno) !== 22000) throw Error('unavailable')
  return obj(reply.data)
}

const paths = {
  likes: 'favorite/song',
  albums: 'favorite/album',
  artists: 'favorite/artist',
  videos: 'favorite/list',
  purchases: 'account/purchase',
  purchasedAlbums: 'account/purchase/album',
  collection: 'favorite/tracklist',
  playlists: 'account/songlist'
}
export const account: ProviderAccount = {
  feeds: [
    'likes',
    'albums',
    'artists',
    'collection',
    'playlists',
    'videos',
    'purchases',
    'purchasedAlbums'
  ],
  async self(client) {
    const data = await read(client, 'account/info')
    return websiteOwner(data.uid ?? data.userId ?? data.id, data.nickname)
  },
  async feed(client, _user, feed, page, list) {
    if (feed === 'playlist') {
      if (!list || !validPlaylistId('QI', list)) throw Error('changed')
      const result = await browse({
        source: 'QI',
        kind: 'playlistId',
        term: list,
        page,
        signal: client.signal
      })
      return { items: result.songs.map((song) => ({ song })), more: !!result.more }
    }
    if (!Object.hasOwn(paths, feed)) throw Error('unsupported')
    const video = feed === 'videos'
    const path = paths[feed as keyof typeof paths] + '?pageSize=50&pageNo=' + page
    const data = await read(client, path + (video ? '&restype=video' : ''))
    if (
      !Array.isArray(data.result) ||
      data.result.length > 50 ||
      (data.pageNo != null && Number(data.pageNo) !== page)
    )
      throw Error('invalid')
    const rows = rowsOf(data.result)
    const items: AccountItem[] = []
    if (feed === 'likes' || feed === 'purchases' || video) {
      for (const row of rows) {
        const id = video ? (row.assetCode ?? row.assetId) : (row.TSID ?? row.assetId)
        if (typeof id !== 'string' || !(video ? /^V\d{1,24}$/ : /^T\d{1,24}$/).test(id)) continue
        for (const song of qiTrack(video ? { ...row, assetCode: id } : { ...row, TSID: id }, video)) {
          if (offFlag(row.canDownload)) song.noDownload = true
          items.push({ song })
        }
      }
    } else {
      const kind =
        feed === 'artists'
          ? 'artist'
          : feed === 'albums' || feed === 'purchasedAlbums'
            ? 'album'
            : 'playlist'
      for (const row of qiCards(kind, rows).items) {
        const card = { title: row.name, image: row.image, subtitle: row.by, trackCount: row.trackCount }
        if (kind === 'playlist' && validPlaylistId('QI', row.id)) items.push({ ...card, playlist: row.id })
        if (kind === 'artist' && /^A\d{1,24}$/.test(row.id))
          items.push({ ...card, entity: { kind: 'artistId', id: row.id } })
        if (kind === 'album' && /^P\d{1,24}$/.test(row.id))
          items.push({ ...card, entity: { kind: 'albumId', id: row.id } })
      }
    }
    const total = resultCount(data.totalNumber ?? data.total)
    const more =
      data.haveMore != null
        ? Number(data.haveMore) === 1
        : total != null
          ? page * 50 < total
          : rows.length === 50
    return { items, more: !!rows.length && more, missing: rows.length - items.length }
  }
}
