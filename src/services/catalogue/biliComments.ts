import { randomInt } from 'node:crypto'
import { obj, rowsOf } from '../media/remote'
import { biliRequests } from '../integrations/biliRead'
import { resultCount, type Row } from './catalogue'
import { biliSigned } from '../search/searchApi'
import { videoPart } from '../../shared/related'
import type { AccountClient } from '../integrations/sourceAccount'

const base = 'https://api.bilibili.com/x/'
const numeric = (id: unknown) => /^[1-9]\d{0,22}$/.test(String(id))
type Position = { key: string; page: number; oid: string; offset: string; total?: number; until: number }
// Keep the opaque server cursor in the main process and bind it to one thread and order.
// Cursors can vary by account even for the same parent video and sort order.
const guestPositions = new Map<string, Position>()
const memberPositions = new WeakMap<AccountClient, Map<string, Position>>()
function positionsFor(client?: AccountClient) {
  if (!client) return guestPositions
  let positions = memberPositions.get(client)
  if (!positions) {
    positions = new Map()
    memberPositions.set(client, positions)
  }
  return positions
}
function remember(positions: Map<string, Position>, position: Position) {
  for (const [k, v] of positions) if (v.until < Date.now()) positions.delete(k)
  if (positions.size >= 128) positions.delete(positions.keys().next().value!)
  let handle: string
  do handle = String(randomInt(1, 2 ** 46))
  while (positions.has(handle))
  positions.set(handle, position)
  return handle
}
export async function biliComments(
  kind: string,
  id: string,
  hot: boolean,
  page: number,
  handle: string | undefined,
  signal: AbortSignal,
  client?: AccountClient
) {
  const { get, signed } = biliRequests(client)
  const positions = positionsFor(client)
  const video = kind === 'video',
    type = video ? '1' : '14'
  const parent = video ? videoPart(id)?.bvid || id : id
  const key = [type, parent, hot].join('-')
  const position = handle ? positions.get(handle) : undefined
  if (
    page > 1 &&
    (!position || position.key !== key || position.page !== page || position.until < Date.now())
  )
    throw Error('cursor')
  let oid = position?.oid || parent
  let count = position?.total
  if (!position && video && /^BV[a-zA-Z0-9]{1,40}$/.test(parent)) {
    const r = await get(base + 'web-interface/view?bvid=' + parent, signal)
    const v = obj(r.data)
    if (Number(r.code) !== 0 || v.bvid !== parent) throw Error('restricted')
    oid = String(v.aid)
    count = resultCount(obj(v.stat).reply)
  }
  if (!numeric(oid)) throw Error('id')
  const offset = position?.offset || ''
  const response = await biliSigned(
    'v2/reply/wbi/main',
    {
      type,
      oid,
      mode: hot ? '3' : '2',
      pagination_str: JSON.stringify({ offset })
    },
    signal,
    signed
  )
  if (response.code !== 0) throw Error('restricted')
  const data = obj(response.data),
    cursor = obj(data.cursor)
  const same = (t: Row) => String(t.oid) === oid && String(t.type) === type
  const list = rowsOf(data.replies).filter(same)
  const reported = resultCount(cursor.all_count)
  let total = reported || count || reported
  if (!list.length && !total && page === 1) {
    const r = await get(base + 'v2/reply/count?type=' + type + '&oid=' + oid, signal)
    if (r.code !== 0) throw Error('restricted')
    total = resultCount(obj(r.data).count)
    if (total == null) throw Error('schema count')
  }
  // Expand only a small number of incomplete thread previews. A failed child never hides the root.
  const budget = AbortSignal.any([signal, AbortSignal.timeout(1400)])
  await Promise.all(
    list
      .filter((t) => numeric(t.rpid) && Number(t.rcount) > rowsOf(t.replies).length)
      .slice(0, 2)
      .map(async (t) => {
        try {
          const r = await get(
            base + 'v2/reply/reply?type=' + type + '&oid=' + oid + '&root=' + t.rpid + '&pn=1&ps=10',
            budget
          )
          if (r.code !== 0) return
          const unique = new Map<string, Row>()
          for (const child of [...rowsOf(t.replies), ...rowsOf(obj(r.data).replies)]) {
            if (same(child) && String(child.root) === String(t.rpid) && numeric(child.rpid))
              unique.set(String(child.rpid), child)
          }
          if (unique.size) t.replies = [...unique.values()].slice(0, 10)
        } catch {
          signal.throwIfAborted()
        }
      })
  )
  signal.throwIfAborted()
  const next = obj(cursor.pagination_reply).next_offset
  const more =
    list.length &&
    !cursor.is_end &&
    typeof next === 'string' &&
    next.length > 0 &&
    next.length <= 2048 &&
    next !== offset
  return {
    list,
    total,
    cursor: more
      ? remember(positions, { key, oid, offset: next, page: page + 1, total, until: Date.now() + 900000 })
      : undefined
  }
}
