import { asRows, get, resultCount, tiles, type Results } from '../catalogue/catalogue'
import { obj } from '../media/remote'

const cursors = new Map<string, { start: number; expires: number }>()

// The friendship API can return 24 entries even when limit is 30.
// Its next_start is the only reliable boundary following a short page.
export async function dtProfile(
  kind: 'follows' | 'fans' | 'albums',
  id: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (!/^[1-9]\d{0,19}$/.test(id) || !Number.isSafeInteger(page) || page < 1) throw Error('id')
  const prefix = kind + ':' + id + ':'
  const path = kind === 'albums' ? 'album/list/by_user' : 'friendship/' + kind
  const hit = cursors.get(prefix + page)
  let initial = hit && hit.expires > Date.now() ? hit.start : 0
  const from = initial > 0 ? page : 1
  if (page - from > 30) throw Error('schema page')
  if (page === 1) for (const key of cursors.keys()) if (key.startsWith(prefix)) cursors.delete(key)
  for (let n = from; n <= page; n++) {
    signal.throwIfAborted()
    const reply = await get(
      'https://www.duitang.com/napi/' + path + '/?user_id=' + id + '&start=' + initial + '&limit=30',
      signal
    )
    signal.throwIfAborted()
    if (reply.status != null && Number(reply.status) !== 1) throw Error('restricted')
    const data = obj(reply.data)
    const rows = asRows(data.object_list)
    const next = resultCount(data.next_start) ?? initial + rows.length
    const total = resultCount(data.total)
    const more =
      next > initial &&
      (data.more != null ? Number(data.more) === 1 : total != null ? next < total : rows.length === 30)
    if (more) {
      if (cursors.size >= 256) cursors.delete(cursors.keys().next().value!)
      cursors.set(prefix + (n + 1), { start: next, expires: Date.now() + 600000 })
    } else cursors.delete(prefix + (n + 1))
    if (n === page) {
      const result =
        kind === 'albums'
          ? tiles('DT', 'album', rows, (t) => [
              t.id,
              t.name,
              obj(t.user).username,
              Array.isArray(t.covers) ? obj(t.covers[0]).path || t.covers[0] : undefined
            ])
          : tiles('DT', 'user', rows, (t) => [t.id, t.username, t.signature, t.avatar])
      return { ...result, more, total }
    }
    if (!more) break
    initial = next
  }
  return { items: [], songs: [], more: false }
}
