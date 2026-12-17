import { asRows, get } from './catalogue'
import { obj } from '../media/remote'

// The PC catalogue may return fewer rows than requested and advances by a server-provided cursor.
const pages = new Map<string, { cursor: string; until: number }>()
export async function sodaArtist(id: string, page: number, albums: boolean, signal: AbortSignal) {
  if (!/^\d{1,24}$/.test(id)) throw Error('id')
  const type = albums ? 'albums' : 'tracks'
  const key = (n: number) => type + '/' + id + '/' + n
  const stored = pages.get(key(page))
  const cursor = page !== 1 && stored && stored.until > Date.now() ? stored.cursor : String((page - 1) * 30)
  const root = 'https://api.qishui.com/luna/'
  const data = await get(
    root + (albums ? 'artists/' : 'pc/artists/') + id + '/' + type + '?cursor=' + cursor + '&count=30',
    signal
  )
  signal.throwIfAborted()
  const code = Number(data.status_code || obj(data.status_info).status_code || 0)
  if (code) throw Error('restricted')
  const next = String(data.next_cursor ?? '')
  const valid = /^\d{1,24}$/.test(next) && BigInt(next) > BigInt(cursor)
  // A successful, empty public result omits the collection rather than returning [].
  const rows =
    data[type] === undefined && data.status_info && next && !data.has_more ? [] : asRows(data[type])
  const more =
    typeof data.has_more === 'boolean' ? data.has_more && valid : rows.length === 30 && (!next || valid)
  if (more && valid) {
    if (pages.size >= 256) pages.delete(pages.keys().next().value!)
    pages.set(key(page + 1), { cursor: next, until: Date.now() + 600000 })
  } else pages.delete(key(page + 1))
  return { rows, more }
}
