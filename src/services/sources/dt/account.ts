import { load } from 'cheerio'
import { accountBody, accountId, accountJson, websiteOwner } from '../../integrations/websiteAccount'
import type { AccountItem, ProviderAccount } from '../../integrations/sourceAccount'
import { cardText } from '../../integrations/accountCards'
import { obj, rowsOf } from '../../media/remote'
import { dtProfile } from '../../profiles/dtProfile'

const base = 'https://www.duitang.com/'
export const account: ProviderAccount = {
  feeds: ['suggestedCreators', 'albums', 'following', 'followers'],
  async self(client) {
    const $ = load(await accountBody(client, base))
    // The official header serializes the current user before any feed data.
    const header = $('script:not([src])')
      .toArray()
      .map((node) => $(node).text())
      .find((text) => /\bvar\s+USER\s*=\s*\{\s*\}/.test(text))
    const id = header?.match(/\bUSER\.ID\s*=\s*['"]?(\d+)['"]?\s*;/)?.[1]
    if (id === '0') throw Error('expired')
    const name = header?.match(/\bUSER\.username\s*=\s*(['"])([^\r\n]{1,160}?)\1\s*;/)?.[2]
    return websiteOwner(id, name)
  },
  async feed(client, user, feed, page) {
    if (feed === 'suggestedCreators') {
      if (page !== 1) return { items: [], more: false }
      const reply = await accountJson(
        client,
        base + 'napi/vienna/feed/list/by_recommend/v3/?offset=&limit=18'
      )
      const feeds = obj(reply.data).feeds
      if (reply.status !== 1 || !Array.isArray(feeds)) throw Error('unavailable')
      const items: AccountItem[] = []
      const seen = new Set<string>()
      // An atlas is not an album. Follow the recommended post to its verified creator.
      for (const row of rowsOf(feeds)) {
        if (row.resource_type !== 'atlas') continue
        const atlas = obj(row.atlas)
        const creator = obj(atlas.sender)
        const profile = accountId(creator.id)
        const title = cardText(creator.username)
        if (!profile || !title || seen.has(profile)) continue
        seen.add(profile)
        items.push({ profile, title, image: cardText(creator.avatar), subtitle: cardText(atlas.desc) })
      }
      return { items, more: false }
    }
    if (!['albums', 'following', 'followers'].includes(feed)) throw Error('unsupported')
    const kind = feed === 'albums' ? 'albums' : feed === 'followers' ? 'fans' : 'follows'
    const data = await dtProfile(kind, user.id, page, client.signal, client)
    const items: AccountItem[] = data.items.map(({ name, id, image, by }) => ({
      title: name,
      image,
      subtitle: by,
      ...(kind === 'albums' ? { entity: { kind: 'albumId' as const, id } } : { profile: id })
    }))
    return { items, more: !!data.more }
  }
}
