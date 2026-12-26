import { load } from 'cheerio'
import { accountBody, websiteOwner } from '../../integrations/websiteAccount'
import type { ProviderAccount } from '../../integrations/sourceAccount'
import { cardText } from '../../integrations/accountCards'
import { forumListings } from '../../catalogue/forumCatalogue'

const home = 'https://www.gggmusic.com/'
const paths = { collection: 'favorite', topics: 'thread' }
function owner($: ReturnType<typeof load>) {
  // Only the server's forum configuration identifies the viewer. The sidebar
  // also contains a generic my.htm link for guests, and rows have author UIDs.
  const config = $('script:not([src])')
    .toArray()
    .map((el) => $(el).text())
    .filter((text) => /\bvar\s+forumarr\s*=/.test(text) && /\bvar\s+gid\s*=/.test(text))
  if (config.length !== 1) throw Error('unavailable')
  const ids = Array.from(config[0].matchAll(/\bvar\s+uid\s*=\s*(\d+)\s*;/g))
  if (ids.length !== 1) throw Error('invalid')
  const uid = ids[0][1]
  if (uid === '0' || $('a.nav-link[href="user-login.htm"]').length) throw Error('expired')
  const nav = $('a[href="my.htm"]').filter((_, el) => !$(el).is('[data-active="my"]'))
  const name = cardText(
    nav.find('.username').first().text(),
    $('.sidebar--title h4').first().text(),
    nav.first().text()
  )
  if (!name && !$('a[href="user-logout.htm"]').length) throw Error('invalid')
  return websiteOwner(uid, name || 'GG Music')
}

export function savedThreads($: ReturnType<typeof load>, path: string, page: number) {
  const list = $('ul.threadlist')
  if (list.length !== 1) throw Error('unavailable')
  const rows = list.find('li.thread')
  if (rows.length > 200) throw Error('invalid')
  // The same plugin also saves help requests, site announcements and albums.
  const music = rows.filter((_, el) => {
    const row = $(el)
    const section = row.find('a[href*="forum-"]').first().attr('href')
    if (section) return /^\/?forum-(?:1|2|3|6|7|9)\.htm$/.test(section)
    return /《[^》]+》|\[(?:MP3|FLAC|WAV|APE|M4A|无损)/i.test(row.find('.subject').text())
  })
  const items = forumListings('GG', $.html(music), undefined, 200).map((song) => ({ song }))
  const more = $('.pagination a[href]')
    .toArray()
    .some((el) => {
      const url = URL.parse($(el).attr('href') || '', home)
      return (
        url?.origin === 'https://www.gggmusic.com' &&
        url.pathname === '/my-' + path + '-' + (page + 1) + '.htm'
      )
    })
  return { items, missing: rows.length - items.length, more: rows.length > 0 && more }
}

export const account: ProviderAccount = {
  feeds: ['collection', 'topics'],
  async self(client) {
    return owner(load(await accountBody(client, home)))
  },
  async feed(client, user, feed, page) {
    if (feed !== 'collection' && feed !== 'topics') throw Error('unsupported')
    const path = paths[feed]
    const url = home + 'my-' + path + (page === 1 ? '' : '-' + page) + '.htm'
    const $ = load(await accountBody(client, url, home))
    if (owner($).id !== user.id) throw Error('changed')
    return savedThreads($, path, page)
  }
}
