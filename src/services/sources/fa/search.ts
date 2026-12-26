import { catalogueFilter, directoryPage, directoryQuery } from '../../search/catalogueFilter'
import { picture } from '../../../shared/picture'
import { createHash } from 'node:crypto'
import { type Local } from '../../../shared/model'
import { body, field, json, remoteTrack, rowsOf } from '../../media/remote'

export async function searchPage(q: string, page: number, signal: AbortSignal) {
  const source = 'FA'
  const text = await body('https://www.chatcyf.com/radio/', signal)
  const { load } = await import('cheerio')
  const $ = load(text),
    items: Local[] = []
  const player = $('#aplayer1'),
    musicset = player.attr('data-songs'),
    nonce = player.attr('data-_nonce')
  if (musicset && nonce) {
    const query = new URLSearchParams({ action: 'hermit', musicset, _nonce: nonce })
    const info = json(await body('https://www.chatcyf.com/wp-admin/admin-ajax.php?' + query, signal))
    const catalog = rowsOf(field(info, 'msg', 'songs'))
    for (const t of catalog) {
      const item = remoteTrack('FA', t.id, t.title, t.author)[0]
      if (item) {
        item.remote!.albumThumbUrl = picture(t.pic) || picture(t.cover) || picture(t.image)
        const link = typeof t.url === 'string' ? URL.parse(t.url)?.href : ''
        if (link && /^https:\/\/(?:(?:www|67373)\.)?chatcyf\.com\/[\w%./-]+\.mp3$/i.test(link))
          item.remote!.url = link
        items.push(item)
      }
    }
  }
  $('audio[src],audio source[src],a[href$=".mp3"]').each((_, el) => {
    const url = $(el).attr('src') || $(el).attr('href') || ''
    if (!/^https:\/\/(?:(?:www|67373)\.)?chatcyf\.com\/[\w%./-]+\.mp3$/i.test(url)) return
    const item = remoteTrack(
      source,
      createHash('sha256').update(url).digest('hex'),
      $(el).attr('title') || decodeURIComponent(url.split('/').pop()!.slice(0, -4)),
      '发姐'
    )[0]
    if (item) {
      item.remote!.url = url
      items.push(item)
    }
  })
  if (!items.length) throw Error('no public audio')
  const matches = catalogueFilter(directoryQuery(source, q))
  const seen = new Set<string>()
  const filtered = items.filter((item) => {
    const key = typeof item.remote?.url === 'string' ? item.remote.url : item.id
    if (seen.has(key) || !matches(item.title + ' ' + item.artist)) return false
    seen.add(key)
    return true
  })
  const { rows, more } = directoryPage(filtered, page)
  return { items: [], songs: rows, more }
}

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  return (await searchPage(q, page, signal)).songs
}
