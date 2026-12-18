import { type Local } from '../../../shared/model'
import { body, json, obj, remoteTrack } from '../../media/remote'

type Category = 1001 | 1002 | 1003 | 1005 | 3114

// The regular results page has no offset. Only the JSON endpoint can continue it.
export async function dbPage(cat: Category, term: string, page: number, signal: AbortSignal) {
  const query = 'search?cat=' + cat + '&q=' + encodeURIComponent(term)
  const { load } = await import('cheerio')
  let html: string
  let more = false
  let publicPage = false
  try {
    const raw = await body('https://www.douban.com/j/' + query + '&start=' + (page - 1) * 20, signal)
    const { items } = obj(json(raw))
    if (!Array.isArray(items) || !items.every((item) => typeof item === 'string')) throw Error('schema')
    more = items.length >= 20
    html = items.join('\n')
  } catch (error) {
    signal.throwIfAborted()
    if (page > 1 || !(error instanceof Error && /^HTTP (403|404|410)$/.test(error.message))) throw error
    html = await body('https://www.douban.com/' + query, signal)
    publicPage = true
  }
  const $ = load(html)
  if (publicPage && !$('.search-result').length) throw Error('restricted')
  const prefix = cat === 1001 ? 'book_' : cat === 3114 ? 'game_' : ''
  const results = $('.result')
  const rows = results.toArray().flatMap((el) => {
    const row = $(el)
    const link = row.find('h3 a').first()
    const meta = link.attr('onclick') || ''
    const category = meta.match(/\bqcat:\s*['"]?(\d+)/)?.[1]
    const id = meta.match(/\bsid:\s*(\d+)\b/)?.[1]
    if (!id || (category && Number(category) !== cat)) return []
    return [
      {
        id: prefix + id,
        title: link.text().trim(),
        artist: row
          .find(cat === 1005 ? '.info' : '.subject-cast')
          .first()
          .text()
          .trim(),
        image: row.find('img').first().attr('src')
      }
    ]
  })
  if (results.length && !rows.length) throw Error('schema')
  return { rows, more }
}

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const { rows } = await dbPage(1003, q, page, signal)
  return rows.flatMap((row) => remoteTrack('DB', row.id, row.title, row.artist, '专辑'))
}
