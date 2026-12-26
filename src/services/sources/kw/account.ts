import { offFlag, onFlag } from '../../../shared/access'
import { accountId, accountJson, websiteOwner } from '../../integrations/websiteAccount'
import {
  accountAvatar,
  playlistStats,
  type AccountClient,
  type ProviderAccount
} from '../../integrations/sourceAccount'
import { cardText } from '../../integrations/accountCards'
import { kwId, playlistArt } from '../../catalogue/kuwo'
import { rowsOf, obj } from '../../media/remote'
import { collectionPage } from './collections'

const home = 'https://www.kuwo.cn/'
const size = 50
// getlistbyuid returns the entire list even for rn=10. Keep one short-lived
// snapshot per sign-in so that later pages cannot repeat the first slice.
async function lists(client: AccountClient, uid: string) {
  const data = await accountJson(
    client,
    'https://nplserver.kuwo.cn/pl.svc?op=getlistbyuid&uid=' +
      uid +
      '&pn=0&rn=100&encode=utf-8&keyset=pl2012&vipver=1&newver=1',
    home
  )
  if (data.result !== 'ok') throw Error('unavailable')
  if (
    !Array.isArray(data.plist) ||
    data.plist.length > 10000 ||
    (data.total !== data.plist.length && data.total !== String(data.plist.length))
  )
    throw Error('invalid')
  const seen = new Set<string>()
  const items = []
  let missing = 0
  let favorite: string | undefined
  for (const row of rowsOf(data.plist)) {
    // Empty system-created favourites can have uid=0. Never turn this
    // placeholder into a navigable list, or accept a different owner.
    if ((row.uid === 0 || row.uid === '0') && row.type === 'MYFAVORITE' && row.musicnum === 0) continue
    if (accountId(row.uid) !== uid) throw Error('changed')
    const playlist = kwId(row.id)
    const title = cardText(row.title)
    if (!offFlag(row.hidden) || !onFlag(row.ispub) || !playlist || !title || seen.has(playlist)) {
      missing++
      continue
    }
    seen.add(playlist)
    if (row.type === 'MYFAVORITE') favorite = playlist
    items.push({
      title,
      playlist,
      image: playlistArt(row),
      ...playlistStats(row.musicnum, row.playnum, row.info)
    })
  }
  return { uid, at: Date.now(), items, missing, favorite }
}
const pages = new WeakMap<AccountClient, Awaited<ReturnType<typeof lists>>>()

export const account: ProviderAccount = {
  feeds: ['likes', 'playlists'],
  async self(client) {
    const uid = accountId(await client.kuwoUserId?.())
    if (!uid) throw Error('expired')
    const response = await accountJson(
      client,
      'https://vip1.kuwo.cn/vip/v2/sysinfo?op=gui&uid=' + uid,
      home
    )
    if (Number(obj(response.meta).code) !== 200) throw Error('unavailable')
    if (response.data === null) throw Error('expired')
    const data = obj(response.data)
    const owner = websiteOwner(data.UID, cardText(data.NICKNAME, data.NAME))
    if (owner.id !== uid) throw Error('expired')
    return { ...owner, avatar: accountAvatar(data.PIC) }
  },
  async feed(client, user, feed, page, list) {
    if (!accountId(user.id)) throw Error('changed')
    if (!['likes', 'playlists', 'playlist'].includes(feed)) throw Error('unsupported')
    client.signal.throwIfAborted()
    let snapshot = pages.get(client)
    if (
      !snapshot ||
      snapshot.uid !== user.id ||
      Date.now() - snapshot.at > 60000 ||
      (feed !== 'playlist' && page === 1)
    ) {
      snapshot = await lists(client, user.id)
      pages.set(client, snapshot)
    }
    const { items, favorite, missing } = snapshot
    if (feed === 'playlists')
      return {
        items: items.slice((page - 1) * size, page * size),
        more: page * size < items.length,
        missing: page === 1 ? missing : 0
      }
    if (feed === 'likes' && !favorite) {
      if (missing) throw Error('privateListUnavailable')
      return { items: [], more: false }
    }
    const id = feed === 'likes' ? favorite : list
    if (!id || !items.some((row) => row.playlist === id)) throw Error('changed')
    const result = await collectionPage(id, false, page, client.signal)
    return { items: result.songs.map((song) => ({ song })), more: !!result.more }
  }
}
