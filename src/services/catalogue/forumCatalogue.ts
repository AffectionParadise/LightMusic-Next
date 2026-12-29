import { checkForumMaintenance, forumAuthorCard } from './forum'
import { validUserId } from '../../shared/user'
import { load } from 'cheerio'
import { metadata, type Results } from './catalogue'
import { body, clean, remoteTrack } from '../media/remote'
import type { Local } from '../../shared/model'

const hosts: Record<string, string> = { HF: 'www.hifiti.net', GG: 'www.gggmusic.com' }
function sitePath(href: string | undefined, site: string) {
  if (!href || !Object.hasOwn(hosts, site)) return ''
  const u = URL.parse(href, 'https://' + hosts[site] + '/')
  return u &&
    u.hostname === hosts[site] &&
    !u.username &&
    !u.password &&
    !u.port &&
    /^https?:$/.test(u.protocol)
    ? u.pathname
    : ''
}
export function forumListings(site: string, html: string, current?: string, limit = 60) {
  const $ = load(html),
    hf = site === 'HF',
    seen = new Set([current]),
    results: Local[] = []
  const selector = current
    ? hf
      ? '.relate_post a[href], .card:has(> .card-header:contains(相关推荐)) li a[href]'
      : 'ul.text-middle.break-all li a[href], ul.list-unstyled li.text-truncate a[href*="thread-"]'
    : hf
      ? 'a[href*="music/"]'
      : 'li.thread a[href*="thread-"],.subject a[href*="thread-"]'
  for (const el of $(selector).toArray()) {
    const a = $(el),
      row = a.closest('li'),
      path = sitePath(a.attr('href'), site)
    const id = path.match(hf ? /^\/music\/(\d{1,20})\/?$/ : /^\/thread-(\d{1,20})\.htm$/)?.[1]
    if (!id || seen.has(id) || a.is('[href*="#"]') || a.closest('.comment,.post-comment').length) continue
    const text = clean(a.text())
      .replace(/\s*\[(?:MP3|FLAC|WAV|APE|M4A|无损)[^\]]*\]$/i, '')
      .trim()
    if (!text || /^(密码错误请|网站公告|本站公告|关于本站|站务公告|注册须知)/.test(text)) continue
    let title = text,
      artist = ''
    const rowWithCredit = hf && row.is('.abc-songlist-item')
    if (rowWithCredit) {
      artist = clean(row.find('.small .text-muted,.haya-post-info-username .username').first().text())
    } else if (hf && (current || row.is('.thread') || a.closest('.abc-rank-list').length)) {
      const pos = text.lastIndexOf(' - ')
      if (pos > 0) {
        title = text.slice(0, pos)
        artist = text.slice(pos + 3)
      }
    } else {
      const m = text.match(/^(.+?)《(.+)》$/) || text.match(/^(.+?)\s*[-–]\s*(.+)$/)
      if (m) {
        artist = m[1]
        title = m[2]
      }
    }
    if (row.is('[class*="top_"]') && !artist) continue
    const cover = row.find('.abc-cover-box img,img.abc-album-cover').first()
    seen.add(id)
    results.push(
      ...metadata(remoteTrack(site, id, title, artist), cover.attr('data-src') || cover.attr('src'))
    )
    if (results.length >= limit) break
  }
  if (!results.length) checkForumMaintenance(site, $)
  if (!results.length && /captcha|请完成验证|access denied/i.test(html)) throw Error('restricted')
  return results
}
export async function forumRelated(site: string, id: string, signal: AbortSignal): Promise<Results> {
  if (!Object.hasOwn(hosts, site) || !/^\d{1,20}$/.test(id)) throw Error('id')
  const origin = 'https://' + hosts[site] + '/'
  const html = await body(origin + (site === 'HF' ? 'music/' + id : 'thread-' + id + '.htm'), signal)
  let songs = forumListings(site, html, id)
  if (!songs.length && site === 'HF') {
    const $ = load(html)
    const artist = $('a[href*="singer/"]')
      .toArray()
      .map((el) => sitePath($(el).attr('href'), site).match(/^\/singer\/(\d{1,20})\/?$/)?.[1])
      .find(Boolean)
    if (artist)
      songs = forumListings(site, await body(origin + 'singer/' + artist, signal))
        .filter((t) => t.remote?.id !== id)
        .slice(0, 10)
  }
  return { items: [], songs, more: false }
}

export async function forumAuthor(
  site: string,
  id: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (!Object.hasOwn(hosts, site) || !validUserId(site, id)) throw Error('id')
  const singer = site === 'HF' && id.startsWith('singer_')
  const path = singer
    ? 'singer/' + id.slice(7) + (page > 1 ? '/' + page : '')
    : 'user-thread-' + id + '-' + page + '.htm'
  const html = await body('https://' + hosts[site] + '/' + path, signal)
  const $ = load(html)
  forumAuthorCard(site, id, $)
  const songs = forumListings(site, html, undefined, 200)
  const next = $('a[href]')
    .toArray()
    .some((el) => {
      const a = $(el)
      const target = sitePath(a.attr('href'), site)
      return singer
        ? target === '/singer/' + id.slice(7) + '/' + (page + 1)
        : target === '/user-thread-' + id + '-' + (page + 1) + '.htm' ||
            target === '/user/thread/' + id + '/' + (page + 1)
    })
  if (
    !songs.length &&
    !$('.singer-list-title,.threadlist,.user-info,.abc-songlist-item,.user-thread,.thread').length
  )
    throw Error('schema')
  return { items: [], songs, more: next }
}
