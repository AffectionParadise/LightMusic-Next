import { playCount } from '../../shared/playCount'
import { load } from 'cheerio'
import { metadata, tiles, type Results, type Context } from '../catalogue/catalogue'
import { body, clean, remoteTrack } from '../media/remote'
import { recommendationParam } from '../../shared/recommendations'
import type { Local } from '../../shared/model'

const host = 'https://5sing.kugou.com/'
export async function fiveSingDirectory(
  { kind, term, page, signal }: Context,
  filter?: { route?: string; tag: string }
): Promise<Results> {
  const [uid, id] = term.split('_')
  const route = filter?.route ?? recommendationParam('FS', kind, term)
  let path: string
  const channel =
    kind === 'userId' ? 'yc' : kind === 'userCoversId' ? 'fc' : kind === 'userBackingId' ? 'bz' : ''
  if (channel) {
    if (!/^\d{1,22}$/.test(term)) throw Error('id')
    path = term + '/' + channel + '/' + page + '.html'
  } else if (kind === 'playlistId') {
    if (!/^\d+_[\da-zA-Z]+$/.test(term)) throw Error('id')
    path = uid + '/dj/' + id + '.html'
  } else if (kind === 'recommended' || kind === 'hot') {
    path =
      'gd/gdList?page=' +
      page +
      '&type=' +
      (kind === 'hot' ? '0' : '1') +
      (filter ? '&tagName=' + encodeURIComponent(filter.tag) : '')
  } else if (kind === 'new' && route !== 'bz') {
    const [channel, sort] = route.split('/')
    const [style, language] = (filter?.tag ?? ' ').split(' ')
    path =
      channel +
      '/list?t=' +
      sort +
      '&s=' +
      encodeURIComponent(style) +
      '&l=' +
      encodeURIComponent(language || '') +
      '&p=' +
      page
  } else {
    path = (kind === 'new' ? 'bz/bzsong' : route) + '/more_' + page + '.shtml'
  }
  const $ = load(await body(host + path, signal))
  const songs: Local[] = []
  const seen = new Set<string>()
  const lists = []
  const titles = kind === 'playlistId' ? $('li.p_rel .s_title a[href]') : null
  const links = titles?.length ? titles : $('a[href]')
  for (const el of links.toArray()) {
    const a = $(el)
    const url = URL.parse(a.attr('href')!, host)
    if (!url || url.hostname !== '5sing.kugou.com' || !['https:', 'http:'].includes(url.protocol)) continue
    const title = clean(a.text() || a.attr('title'))
    if (!title || /^(?:试听|下载|收藏|播放|分享|评论|加入播放列表)$/.test(title)) continue
    const row = a.closest('dl,tr,li')
    const cover = row.find('img').first().attr('src')
    if (kind === 'recommended' || kind === 'hot') {
      const match = url.pathname.match(/^\/(\d+)\/dj\/([\da-zA-Z]+)\.html$/)
      if (match)
        lists.push({
          id: match[1] + '_' + match[2],
          title,
          cover,
          author: row.find('a[href*="/default.html"]').last().text().trim()
        })
      continue
    }
    const match = url.pathname.match(/^\/(yc|fc|bz)\/(\d+)\.html$/)
    if (!match || (channel && match[1] !== channel)) continue
    const key = match[1] + '_' + match[2]
    if (!titles?.length && seen.has(key)) continue
    seen.add(key)
    const author = row
      .find('p.m_z a,td:nth-child(3) a,a[href*="5sing.kugou.com/"]')
      .filter((_, v) => !!$(v).text().trim() && /\/\d+\/?(?:default\.html)?$/.test($(v).attr('href') || ''))
      .first()
    const artist = clean(author.text()).replace(/^音乐人[：:]\s*/, '')
    const artistId = author.attr('href')?.match(/\/(\d+)\/?(?:default\.html)?$/)?.[1]
    songs.push(
      ...metadata(remoteTrack('FS', key, title, artist), cover, {
        playCount: playCount(row.find('.s_palynum, .s_playnum').first().text().trim()),
        credits: artistId && artist ? [{ id: artistId, name: artist }] : undefined
      })
    )
    if (songs.length >= (kind === 'playlistId' ? 15000 : 200)) break
  }
  const result =
    kind === 'hot' || kind === 'recommended'
      ? tiles('FS', 'playlist', lists, (t) => [t.id, t.title, t.author, t.cover])
      : { items: [], songs }
  const pages = $('.page_num a, .page_number a, .page_list a, .msg_page_list a, .page a')
    .toArray()
    .map((t) => Number($(t).text().trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
  if (kind === 'playlistId')
    return {
      items: [],
      songs: songs.slice((page - 1) * 30, page * 30),
      total: songs.length,
      more: page * 30 < songs.length
    }
  if (pages.length)
    return {
      ...result,
      more:
        Math.max(...pages) > page ||
        $('.page_num a')
          .toArray()
          .some((t) => /下一页/.test($(t).text()))
    }
  return { ...result, more: result.songs.length >= 20 || result.items.length >= 16 }
}

// On a TLS failure the search connection stays closed. Only index public, verified catalogue pages.
export async function fiveSingMatches(
  kind: 'song' | 'playlist',
  term: string,
  page: number,
  signal: AbortSignal,
  error: unknown
): Promise<Results> {
  signal.throwIfAborted()
  const code = error instanceof Error ? (error.cause as { code?: string })?.code : ''
  if (code !== 'ERR_TLS_CERT_ALTNAME_INVALID') throw error
  const norm = (v: string) => v.normalize('NFKC').toLowerCase().trim()
  const words = norm(term).split(/\s+/).filter(Boolean)
  if (!words.length) throw error
  const matches = (text: string) => words.every((w) => norm(text).includes(w))
  const jobs: Context['kind'][] = kind === 'song' ? ['new', 'hotSongs'] : ['hot', 'recommended']
  const pages = await Promise.allSettled(
    jobs.map((k) => fiveSingDirectory({ source: 'FS', kind: k, page: 1, term: '', signal }))
  )
  signal.throwIfAborted()
  const rows = pages.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  const start = (page - 1) * 30
  const tracks = rows.flatMap((r) => r.songs).filter((t) => matches(t.title + ' ' + t.artist))
  const lists = rows.flatMap((r) => r.items).filter((t) => matches(t.name + ' ' + (t.by || '')))
  const songs = [...new Map(tracks.map((t) => [t.id, t])).values()]
  const items = [...new Map(lists.map((t) => [t.id, t])).values()]
  const total = items.length + songs.length
  if (!total) throw error
  return {
    items: items.slice(start, start + 30).map((t) => ({ ...t, catalogueMatch: true })),
    songs: songs
      .slice(start, start + 30)
      .map((t) => ({ ...t, remote: { ...t.remote, catalogueMatch: true } })),
    total,
    more: start + 30 < total
  }
}
