import { cardText } from '../../integrations/accountCards'
import { cardImage, type AccountClient, type Self } from '../../integrations/sourceAccount'
import { obj, rowsOf } from '../../media/remote'
import { musicRpc } from '../../integrations/qqAccount'

const filters = {
  dislikedArtists: [2, 'Singers', 'SingersLastid'],
  dislikedSongs: [3, 'Songs', 'SongLastid'],
  dislikedStyles: [4, 'Styles', 'StyleLastid']
} as const

type FilterCursor = { page: number; last: string; seen: Set<string> }

const filterPages = new WeakMap<AbortSignal, Map<string, FilterCursor>>()

export async function dislikes(client: AccountClient, user: Self, feed: keyof typeof filters, page: number) {
  const [cmd, field, cursor] = filters[feed]
  const pages = filterPages.get(client.signal) ?? new Map<string, FilterCursor>()
  filterPages.set(client.signal, pages)
  const key = user.id + ':' + feed
  if (page === 1) pages.delete(key)
  const state = pages.get(key)
  if (page > 1 && state?.page !== page) throw Error('changed')
  const data = await musicRpc(client, 'music.feedback.FeedbackBlack', 'GetDislikeList', {
    Cmd: cmd, Page: page, ...(state && { [cursor]: state.last })
  })
  // Page 字段未必等于请求页码，按来源各类型的 ID 游标翻页。
  if (data.Retcode !== 0) throw Error('unavailable')
  const rows = data[field]
  if (!Array.isArray(rows)) throw Error('invalid')
  const items = rowsOf(rows).flatMap((row) => {
    const title = cardText(row.Name)
    return title ? [{ title, ...cardImage(row.Img) }] : []
  })
  const id = obj(rows.at(-1)).ID
  const seen = state?.seen ?? new Set<string>()
  const last = typeof id === 'string' || Number.isSafeInteger(id) ? String(id) : ''
  const more = /^[1-9]\d{0,23}$/.test(last) && !seen.has(last)
  if (more) pages.set(key, { page: page + 1, last, seen: seen.add(last) })
  else pages.delete(key)
  return { items, missing: rows.length - items.length, more }
}
