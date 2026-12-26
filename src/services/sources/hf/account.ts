import { load } from 'cheerio'
import { forumListings } from '../../catalogue/forumCatalogue'
import type { AccountClient, ProviderAccount } from '../../integrations/sourceAccount'
import { accountBody, accountId, websiteOwner } from '../../integrations/websiteAccount'

const home = 'https://www.hifiti.net/'

function path(href?: string) {
  const url = URL.parse(href || '', home)
  return url && url.origin + '/' === home && !url.username && !url.password && !url.search && !url.hash
    ? url.pathname.replace(/\/$/, '')
    : ''
}

async function forumPage(client: AccountClient, route: string, expected?: string) {
  const $ = load(await accountBody(client, home + route, home))
  // Topic text can mention maintenance even when the viewer is signed in.
  if (
    $('h4')
      .toArray()
      .some(
        (el) =>
          !$(el).closest('.thread, .message').length &&
          /^(?:(?:大版本|系统|网站)?维护升级中|网站维护中)/.test($(el).text().trim())
      )
  )
    throw Error('maintenance')
  // Only read the viewer in the site's inline configuration. A row or
  // submitted post can contain someone else's user ID and profile link.
  const config = $('script:not([src])')
    .toArray()
    .map((el) => $(el).text())
    .filter((s) => /\bvar\s+forumarr\s*=/.test(s) && /\bvar\s+forum_alias\s*=\s*\{[^}]*"music"/.test(s))
  if (config.length !== 1) throw Error('unavailable')
  const ids = [...config[0].matchAll(/\bvar\s+uid\s*=\s*(\d+)\s*;/g)]
  if (ids.length !== 1) throw Error('invalid')
  const uid = ids[0][1]
  const nav = $('#header a[href]')
  const links = (route: string) => nav.filter((_, a) => path($(a).attr('href')) === route)
  if (uid === '0' || links('/user/login').length) throw Error('expired')
  const me = links('/my').add(links('/user/' + uid))
  if (!me.length && !links('/user/logout').length) throw Error('invalid')
  const user = websiteOwner(
    uid,
    me.find('.username').first().text().trim() || me.first().text().trim() || 'HiFiTi'
  )
  if (expected && user.id !== expected) throw Error('changed')
  return { $, user }
}

export const account: ProviderAccount = {
  feeds: ['collection', 'topics', 'fm'],
  async self(client) {
    return (await forumPage(client, '')).user
  },
  async feed(client, user, feed, page) {
    if (feed !== 'collection' && feed !== 'topics' && feed !== 'fm') throw Error('unsupported')
    const { $: menu } = await forumPage(client, 'my', user.id)
    // Discover the route on this installation. Never follow an arbitrary
    // account link or assume the plugin paths from a different forum.
    const route = menu('#header, .nav, .list-group, .sidebar, .dropdown-menu')
      .find('a[href]')
      .toArray()
      .map((a) => path(menu(a).attr('href')))
      .find((p) => (feed === 'topics' ? p === '/my/thread' : /^\/my\/favorites?$/.test(p)))
    if (!route) throw Error('privateListUnavailable')
    const { $ } = await forumPage(client, route.slice(1) + (page > 1 ? '/' + page : ''), user.id)
    const list = $('.threadlist')
    if (list.length !== 1) throw Error('privateListUnavailable')
    const rows = list.find('li.thread, li.abc-songlist-item')
    if (rows.length > 200) throw Error('invalid')
    if (!rows.length && !/暂无|没有|空空如也/.test(list.text())) throw Error('privateListUnavailable')
    const songs = forumListings('HF', $.html(rows), undefined, 200)
    const more =
      !!rows.length &&
      $('.pagination a[href]')
        .toArray()
        .some((a) => path($(a).attr('href')) === route + '/' + (page + 1))
    if (feed !== 'fm')
      return { items: songs.map((song) => ({ song })), missing: rows.length - songs.length, more }

    const seed = accountId(songs[0]?.remote?.id)
    if (!seed) return { items: [], more, missing: rows.length }
    const { $: detail } = await forumPage(client, 'music/' + seed, user.id)
    const saved = new Set(songs.map((song) => song.remote?.id))
    const items = forumListings('HF', detail.html(), seed)
      .filter((song) => !saved.has(song.remote?.id))
      .map((song) => ({ song }))
    if (!items.length && !detail('.relate_post, .card-header:contains(相关推荐)').length)
      throw Error('privateListUnavailable')
    return { items, more }
  }
}
