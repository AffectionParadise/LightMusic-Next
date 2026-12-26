import { load } from 'cheerio'
import { cardText } from '../../integrations/accountCards'
import { accountId, accountJson, websiteOwner } from '../../integrations/websiteAccount'
import type { AccountItem, ProviderAccount } from '../../integrations/sourceAccount'
import { fiveSingDirectory } from '../../integrations/fiveSing'
import { extendedProfile } from '../../profiles/extendedProfile'
import { body, remoteTrack } from '../../media/remote'

const base = 'https://5sing.kugou.com/'
export const account: ProviderAccount = {
  feeds: ['likes', 'collection', 'following', 'followers'],
  async self(client) {
    const info = await accountJson(client, 'https://5sservice.kugou.com/user/checkstatus', base)
    if (info.isLogin === false) throw Error('expired')
    if (info.isLogin !== true) throw Error('invalid')
    return websiteOwner(info.id, info.nickname)
  },
  async feed({ signal }, user, feed, page, list) {
    const id = accountId(user.id)
    if (!id) throw Error('invalid')
    if (feed === 'playlist') {
      if (!list || !/^[1-9]\d{0,19}_[a-zA-Z0-9]{1,64}$/.test(list)) throw Error('changed')
      const result = await fiveSingDirectory({ source: 'FS', kind: 'playlistId', term: list, page, signal })
      return { items: result.songs.map((song) => ({ song })), more: !!result.more }
    }
    if (feed === 'following' || feed === 'followers') {
      const result = await extendedProfile(
        'FS',
        feed === 'following' ? 'userFollowsId' : 'userFansId',
        id,
        page,
        signal
      )
      if (!result) throw Error('invalid')
      return {
        items: result.items.map((u) => ({ title: u.name, profile: u.id, image: u.image })),
        more: !!result.more
      }
    }
    if (feed !== 'likes' && feed !== 'collection') throw Error('unsupported')
    // Public profiles may redirect to a custom alias. Never send login cookies to the alias.
    const directory = feed === 'collection'
    const html = await body(base + id + '/musicbox/' + (directory ? 'gd/' : '') + page + '.html', signal)
    if (html.match(/\bvar\s+OwnerUserID\s*=\s*([1-9]\d*)\s*;/)?.[1] !== id) throw Error('invalid')
    const $ = load(html)
    const items: AccountItem[] = []
    const seen = new Set<string>()
    for (const node of $(directory ? 'a[href*="/dj/"]' : 'strong.list_name a[href]').toArray()) {
      const a = $(node)
      const url = URL.parse(a.attr('href') || '', base)
      if (!url || !['https:', 'http:'].includes(url.protocol) || url.host !== '5sing.kugou.com') continue
      const m = directory
        ? url.pathname.match(/^\/([1-9]\d{0,19})\/dj\/([a-zA-Z0-9]{1,64})\.html$/)
        : url.pathname.match(/^\/(yc|fc|bz)\/([1-9]\d{0,19})\.html$/)
      const title = cardText(a.attr('title') || a.text().trim())
      if (!m || !title || seen.has(m[0])) continue
      seen.add(m[0])
      const key = m[1] + '_' + m[2]
      if (directory)
        items.push({ title, playlist: key, image: a.closest('li,dl').find('img').first().attr('src') })
      else {
        const artist = cardText(a.parent().siblings('.tips_gray').find('a').first().text().trim())
        for (const song of remoteTrack('FS', key, title, artist)) items.push({ song })
      }
    }
    const more = $('a[href]')
      .toArray()
      .some(
        (el) =>
          /下一页/.test($(el).text()) &&
          $(el)
            .attr('href')
            ?.endsWith('/' + (page + 1) + '.html')
      )
    return { items, more: !!items.length && more }
  }
}
