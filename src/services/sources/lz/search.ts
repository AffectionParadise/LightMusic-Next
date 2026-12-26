import { directoryHits } from '../../search/sourceSearch'
import { catalogueFilter, directoryPage, directoryQuery } from '../../search/catalogueFilter'
import { asRows, get, type Row } from '../../catalogue/catalogue'
import { clean, field } from '../../media/remote'

async function albums(page: number, size: number, signal: AbortSignal) {
  signal.throwIfAborted()
  const data = await get(
    'https://www.lizhinb.com/api/v1/music/albums?per_page=' + size + '&page=' + page,
    signal
  )
  if (field(data, 'data', 'anti') || [-412, -352].includes(Number(data.code))) throw Error('restricted')
  if (data.page != null && Number(data.page) !== page) throw Error('schema')
  const rows = asRows(data.items)
  const more = data.pages != null ? page < Number(data.pages) : rows.length === size
  return { rows, more }
}

export async function albumPage(term: string, page: number, signal: AbortSignal) {
  if (!term.trim()) return albums(page, 30, signal)
  // The server ignores search terms. Collect bounded public pages in source
  // order and apply the same filter before paginating both search entry points.
  const matches = catalogueFilter(term)
  const seen = new Set<string>()
  const filtered: Row[] = []
  for (let n = 1; n <= 5; n++) {
    const { rows, more } = await albums(n, 100, signal)
    const before = seen.size
    for (const row of rows) {
      const id = clean(row.slug || row.id)
      const title = clean(row.title)
      if (!/^[\w-]{1,120}$/.test(id) || seen.has(id) || !title) continue
      seen.add(id)
      if (matches(title + ' ' + (clean(row.artist) || '李志'))) filtered.push(row)
    }
    if (!more || filtered.length > page * 30) break
    if (seen.size === before || n === 5) throw Error('schema')
  }
  return directoryPage(filtered, page)
}

export async function searchPage(q: string, page: number, signal: AbortSignal) {
  const { rows, more } = await albumPage(directoryQuery('LZ', q), page, signal)
  return { items: [], songs: directoryHits('LZ', rows, false), more }
}

export async function search(q: string, page: number, signal: AbortSignal) {
  return (await searchPage(q, page, signal)).songs
}
