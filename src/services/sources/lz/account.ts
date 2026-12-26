import { cardText } from '../../integrations/accountCards'
import { accountId, accountJson, websiteOwner } from '../../integrations/websiteAccount'
import type { AccountItem, ProviderAccount } from '../../integrations/sourceAccount'
import { metadata, resultCount } from '../../catalogue/catalogue'
import { obj, remoteTrack } from '../../media/remote'

const base = 'https://www.lizhinb.com/api/v1/account/'
const limit = 30
export const account: ProviderAccount = {
  feeds: ['likes', 'playlists'],
  async self(client) {
    const data = await accountJson(client, base + 'session')
    if (data.user === null) throw Error('expired')
    const user = obj(data.user)
    return websiteOwner(user.id, user.name)
  },
  async feed(client, user, feed, page, list) {
    const directory = feed === 'playlists'
    const nested = feed === 'playlist'
    if (nested) {
      if (!accountId(list)) throw Error('changed')
    } else if (!directory && feed !== 'likes') throw Error('unsupported')
    const data = await accountJson(
      client,
      base + (nested ? 'playlists/' + list : directory ? 'playlists' : 'favorites')
    )
    if (nested && accountId(obj(data.list).id) !== list) throw Error('changed')
    const rows = directory ? data.lists : data.tracks
    if (!Array.isArray(rows)) throw Error('invalid')
    const slice = rows.slice((page - 1) * limit, page * limit)
    const items: AccountItem[] = []
    for (const raw of slice) {
      const row = obj(raw)
      const id = accountId(row.id)
      if (!id) continue
      if (directory) {
        const title = cardText(row.name)
        if (title) {
          const item = {
            playlist: id,
            title,
            trackCount: resultCount(row.track_count ?? row.count),
            directory: { private: true, owner: user.id }
          }
          items.push(item)
        }
      } else {
        const title = cardText(row.title)
        if (!title) continue
        const songs = metadata(
          remoteTrack('LZ', id, title, cardText(row.artist) || '李志', cardText(row.album), row.seconds),
          row.image,
          { slug: row.slug }
        )
        for (const song of songs) items.push({ song })
      }
    }
    return { items, more: page * limit < rows.length, missing: slice.length - items.length }
  }
}
