import { load } from 'cheerio'
import { metadata } from '../../catalogue/catalogue'
import { accountBody, accountId, websiteOwner } from '../../integrations/websiteAccount'
import type { AccountClient, ProviderAccount } from '../../integrations/sourceAccount'
import { json, obj, remoteTrack, responseBytes } from '../../media/remote'

const home = 'https://www.chatcyf.com/'
const api = home + 'wp-json/wp/v2/'
const dashboard = home + 'user/'

async function self(client: AccountClient) {
  // Cookie authentication needs the current session's REST nonce. Keep it
  // local to this pair of same-origin requests, never in account state.
  const { signal } = client
  signal.throwIfAborted()
  const response = await client.fetch(home + 'wp-admin/admin-ajax.php?action=rest-nonce', { signal })
  if (response.status === 401) {
    await response.body?.cancel()
    throw Error('expired')
  }
  if (response.status === 400) {
    // WordPress returns a literal 0 to visitors. A proxy error must not
    // invalidate a saved session.
    const body = await responseBytes(new Response(response.body), 128)
    throw Error(body.toString().trim() === '0' ? 'expired' : 'unavailable')
  }
  const nonce = (await responseBytes(response, 128)).toString().trim()
  signal.throwIfAborted()
  if (nonce === '0' || nonce === '-1') throw Error('expired')
  if (!/^[a-zA-Z0-9]{10}$/.test(nonce)) throw Error('unavailable')
  const me = await client.fetch(api + 'users/me?_fields=id,name', {
    signal,
    headers: { 'X-WP-Nonce': nonce }
  })
  if (me.status === 401) {
    await me.body?.cancel()
    throw Error('expired')
  }
  const data = obj(json((await responseBytes(me, 16384)).toString()))
  signal.throwIfAborted()
  return websiteOwner(data.id, data.name)
}

type Page = ReturnType<typeof load>
function topicId(href?: string) {
  const url = URL.parse(href || '', home)
  return url && url.origin + '/' === home && !url.username && !url.password
    ? url.pathname.match(/^\/topics\/([1-9]\d{0,19})\/?$/)?.[1]
    : undefined
}

function posts($: Page, selector: string) {
  const result = new Map<string, string | undefined>()
  for (const a of $(selector).find('a[href*="topics/"]').toArray()) {
    const link = $(a)
    if (link.closest('aside, footer, .sidebar, .comments').length) continue
    const id = topicId(link.attr('href'))
    if (!id || result.has(id)) continue
    const image = link.closest('.post, li, tr').find('img').first()
    result.set(id, image.attr('data-src') || image.attr('src'))
    if (result.size > 100) throw Error('invalid')
  }
  return result
}

async function videos(client: AccountClient, candidates: ReturnType<typeof posts>) {
  if (!candidates.size) return []
  const ids = [...candidates.keys()]
  const read = async (path: string) => {
    const data = json(await accountBody(client, api + path, home))
    if (!Array.isArray(data) || data.length > 100) throw Error('unavailable')
    return data.map(obj)
  }
  // Modown saves ordinary articles and videos together. The site's /video/
  // taxonomy has child categories, and posts often carry only a child ID.
  const [roots, articles] = await Promise.all([
    read('categories?slug=video&_fields=id,link,slug'),
    read(
      'posts?include=' +
        ids.join(',') +
        '&per_page=100&orderby=include&_fields=id,title,link,categories,status,type'
    )
  ])
  const root =
    roots.length === 1 && roots[0].link === home + 'video/' && roots[0].slug === 'video'
      ? accountId(roots[0].id)
      : undefined
  if (!root) throw Error('unavailable')
  const sub = await read('categories?parent=' + root + '&per_page=100&_fields=id,link,parent')
  const categories = new Set([root])
  for (const child of sub) {
    const id = accountId(child.id)
    if (
      id &&
      accountId(child.parent) === root &&
      typeof child.link === 'string' &&
      child.link.startsWith(home + 'video/')
    )
      categories.add(id)
  }
  const byId = new Map(articles.map((row) => [accountId(row.id), row]))
  return ids.flatMap((id) => {
    const row = byId.get(id)
    if (
      !row ||
      row.status !== 'publish' ||
      row.type !== 'post' ||
      row.link !== home + 'topics/' + id + '/' ||
      !Array.isArray(row.categories) ||
      !row.categories.some((c) => categories.has(accountId(c) || ''))
    )
      return []
    const title = obj(row.title).rendered
    if (typeof title !== 'string') return []
    const name = load(title, {}, false).root().text()
    return metadata(remoteTrack('FA', id, name, '发姐', 'MV', 0, true), candidates.get(id)).map((song) => ({
      song: { ...song, noDownload: true }
    }))
  })
}

export async function relatedVideos(client: AccountClient, seed: string, excluded: Set<string>) {
  if (!accountId(seed)) throw Error('invalid')
  const $ = load(await accountBody(client, home + 'topics/' + seed + '/', home))
  if (!$('.single-related .relateds').length) throw Error('privateListUnavailable')
  const candidates = posts($, '.single-related .relateds')
  candidates.delete(seed)
  for (const id of excluded) candidates.delete(id)
  return videos(client, candidates)
}

function collectionUrl(href: string, page: number) {
  const u = URL.parse(href, dashboard)
  if (!u || u.origin + u.pathname !== dashboard || u.username || u.password || u.hash) return
  const entries = [...u.searchParams]
  if (entries.length !== (page === 1 ? 1 : 2)) return
  const menu = entries.find(
    ([key, value]) =>
      /^(action|tab|type|page|mod)$/.test(key) && /^(collect|collection|favorites?|bookmarks?)$/.test(value)
  )
  if (!menu) return
  const next = entries.find(([key, value]) => key === 'paged' && value === String(page))
  if (page > 1 && !next) return
  return dashboard + '?' + menu.join('=') + (next ? '&' + next.join('=') : '')
}

async function saved(client: AccountClient, owner: string, page: number) {
  const member = async (url: string) => {
    const $ = load(await accountBody(client, url, dashboard))
    if (!$('body.logged-in').length) throw Error('privateListUnavailable')
    return $
  }
  const menu = await member(dashboard)
  const route = menu('a[href]')
    .toArray()
    .filter((a) => /收藏/.test(menu(a).text()))
    .map((a) => collectionUrl(menu(a).attr('href') || '', 1))
    .find(Boolean)
  if (!route) throw Error('privateListUnavailable')
  const $ = await member(route + (page > 1 ? '&paged=' + page : ''))
  if ((await self(client)).id !== owner) throw Error('changed')
  // The member stylesheet uses separate post, grid and comment lists.
  // Never collect links from sidebars, comments or a generic landing page.
  const scope = '.user-main .user-postlist, .user-main .user-gridlist, .user-main .user-collect'
  const candidates = posts($, scope)
  if (!candidates.size && !/暂无收藏|还没有收藏|没有收藏|暂无数据/.test($('.user-main').text()))
    throw Error('privateListUnavailable')
  const more =
    !!candidates.size &&
    $('.user-main .pagination a[href], .user-main a.page-numbers')
      .toArray()
      .some((a) => collectionUrl($(a).attr('href') || '', page + 1) === route + '&paged=' + (page + 1))
  return { candidates, more }
}

export const account: ProviderAccount = {
  feeds: ['videos', 'suggestedVideos'],
  self,
  async feed(client, user, feed, page) {
    if (feed !== 'videos' && feed !== 'suggestedVideos') throw Error('unsupported')
    const { candidates, more } = await saved(client, user.id, page)
    const items = await videos(client, candidates)
    const seed = accountId(items[0]?.song.remote?.id)
    if (feed === 'suggestedVideos' && seed)
      return { items: await relatedVideos(client, seed, new Set(candidates.keys())), more }
    return { items, more, missing: candidates.size - items.length }
  }
}
