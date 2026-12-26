import { load } from 'cheerio'
import { accountBody } from '../../integrations/websiteAccount'
import type { AccountItem, ProviderAccount } from '../../integrations/sourceAccount'
import { cardText } from '../../integrations/accountCards'
import { validUserId } from '../../../shared/user'

const base = 'https://music.douban.com/'
function owner($: ReturnType<typeof load>) {
  const nav = $('#db-global-nav .top-nav-info')
  if (nav.find('a[href*="passport/login"]').length) throw Error('expired')
  const path = nav.find('a[href^="https://www.douban.com/people/"]').first().attr('href')
  const slug = path?.match(/^https:\/\/www\.douban\.com\/people\/([\w-]{1,100})\/?$/)?.[1]
  const name = cardText(
    nav
      .find('.bn-more span')
      .first()
      .text()
      .trim()
      .replace(/的[账帐][号户]$/, '')
  )
  if (!slug || !validUserId('DB', slug) || !name) throw Error('invalid')
  return { id: 'DB:' + slug, name: name.slice(0, 80) }
}

export const account: ProviderAccount = {
  feeds: ['albums', 'wishAlbums', 'listeningAlbums'],
  async self(client) {
    return owner(load(await accountBody(client, base)))
  },
  async feed(client, user, feed, page) {
    const slug = user.id.slice(3)
    if (!user.id.startsWith('DB:') || !validUserId('DB', slug)) throw Error('changed')
    const action =
      feed === 'albums'
        ? 'collect'
        : feed === 'wishAlbums'
          ? 'wish'
          : feed === 'listeningAlbums'
            ? 'do'
            : ''
    if (!action) throw Error('unsupported')
    const path = 'people/' + slug + '/' + action
    const $ = load(await accountBody(client, base + path + '?start=' + (page - 1) * 15, base))
    if (owner($).id !== user.id) throw Error('changed')
    if (!$('.grid-view').length) throw Error('unavailable')
    const items: AccountItem[] = []
    const seen = new Set<string>()
    const rows = $('.grid-view .item').toArray()
    for (const node of rows) {
      const box = $(node)
      const anchor = box.find('.title a').first()
      const id = anchor
        .attr('href')
        ?.match(/^https:\/\/music\.douban\.com\/subject\/([1-9]\d{0,19})\/?$/)?.[1]
      const title = cardText(anchor.text())
      if (!id || !title || seen.has(id)) continue
      seen.add(id)
      // Douban music entries currently have information cards only.
      const description = cardText(box.find('.intro').text())
      items.push({
        title,
        image: box.find('img').attr('src'),
        subtitle: description?.split('/')[0].trim(),
        description
      })
    }
    const next = URL.parse($('.paginator .next a').attr('href') ?? '', base + path)
    const more =
      !!next &&
      next.origin === new URL(base).origin &&
      next.pathname === '/' + path &&
      Number(next.searchParams.get('start')) === page * 15
    return { items, more, missing: rows.length - items.length }
  }
}
