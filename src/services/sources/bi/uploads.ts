import { asRows, get, resultCount, tracks, type Results, type Row } from '../../catalogue/catalogue'
import { clean, obj, rowsOf } from '../../media/remote'
import { biliSigned } from '../../search/searchApi'
import { api, bv, checked, numberId, optional, read, video } from './common'
import { view } from './details'
import { onFlag } from '../../../shared/access'

const pageSize = 30
const pages = new Map<string, { time: number; result: Results }>()
const archives = new Map<string, { time: number; rows: Row[]; total: number; author?: string }>()
function remember<T extends { time: number }>(store: Map<string, T>, key: string, value: T, max: number) {
  store.delete(key)
  store.set(key, value)
  if (store.size > max) store.delete(store.keys().next().value!)
}
function recent<T extends { time: number }>(store: Map<string, T>, key: string, ttl: number) {
  const value = store.get(key)
  if (value && Date.now() - value.time < ttl) return value
  store.delete(key)
}
function forget(mid: string) {
  for (const table of [pages, archives]) {
    for (const key of table.keys()) if (key.startsWith(mid + '/')) table.delete(key)
  }
}

// This independent public index includes joint productions. A different upMid
// may be the lead uploader. Only admit such a row with matching staff evidence.
async function publicUploads(
  mid: string,
  page: number,
  byViews: boolean,
  signal: AbortSignal
): Promise<Results> {
  // One bounded public response covers up to three adjacent UI pages. Validate
  // ownership only for the visible slice, including when returning to an earlier page.
  const blockSize = pageSize * 3
  const offset = (page - 1) * pageSize
  const block = Math.floor(offset / blockSize) + 1
  const key = mid + '/' + byViews + '/' + block
  let record = recent(archives, key, 120000)
  if (!record) {
    const data = obj(
      await read(
        'series/recArchivesByKeywords?mid=' +
          mid +
          '&keywords=&pn=' +
          block +
          '&ps=' +
          blockSize +
          (byViews ? '&orderby=views' : ''),
        signal
      )
    )
    const paging = obj(data.page)
    const total = resultCount(paging.total)
    const size = resultCount(paging.size)
    if (
      Number(paging.num) !== block ||
      !size ||
      size > blockSize ||
      total == null ||
      (block > 1 && size !== blockSize)
    )
      throw Error('schema page')
    const rows = asRows(data.archives ?? (total === 0 ? [] : undefined))
    if (rows.length > size || rows.length > total) throw Error('schema archives')
    const author = await optional(signal, async (s) => {
      const profile = obj(
        obj(checked(await get(api + 'web-interface/card?mid=' + mid + '&photo=true', s))).card
      )
      return String(profile.mid) === mid ? clean(profile.name) : ''
    })
    signal.throwIfAborted()
    record = { time: Date.now(), rows, total, author }
    if (rows.length === Math.min(blockSize, total - (block - 1) * blockSize))
      remember(archives, key, record, 8)
  }
  const { total, rows, author } = record
  const start = offset % blockSize
  const list = rows.slice(start, start + pageSize)
  if (!list.length && total > offset) throw Error('schema archives')
  const result = await verifiedUploads(list, mid, signal, true, author)
  return {
    ...result,
    total,
    more: offset + pageSize < total,
    bili: { partial: result.songs.length === list.length ? 'archive' : 'archiveFiltered' }
  }
}

async function verifiedUploads(
  list: Row[],
  mid: string,
  signal: AbortSignal,
  index: boolean,
  author?: string
) {
  const uploader = (t: Row) => numberId(index ? t.upMid : (t.mid ?? mid))
  const collaborations = list
    .filter(
      (t) =>
        bv(t.bvid) &&
        numberId(t.aid) &&
        uploader(t) &&
        uploader(t) !== mid &&
        (index || Number(t.is_union_video) === 1)
    )
    .slice(0, 6)
  const validated = new Map<string, Row>()
  const budget = AbortSignal.any([signal, AbortSignal.timeout(3200)])
  for (let i = 0; i < collaborations.length && !budget.aborted; i += 2) {
    await Promise.all(
      collaborations.slice(i, i + 2).map(async (t) => {
        const id = bv(t.bvid)
        const details = await optional(signal, () => view(id, budget))
        if (
          details &&
          String(details.aid) === String(t.aid) &&
          String(obj(details.owner).mid) === uploader(t) &&
          rowsOf(details.staff).some((p) => String(p.mid) === mid)
        )
          validated.set(id, details)
      })
    )
  }
  signal.throwIfAborted()
  const seen = new Set<string>()
  const result = tracks(list, (t) => {
    const id = bv(t.bvid)
    if (!id || seen.has(id) || Number(t.state) < 0) return []
    seen.add(id)
    if (uploader(t) === mid) return video({ ...t, mid, author: t.author || author })
    const details = validated.get(id)
    return details ? video(details) : []
  })
  if (list.length && !result.songs.length) throw Error(index ? 'restricted' : 'schema id')
  return result
}

export async function uploads(
  kind: string,
  mid: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (!numberId(mid) || !Number.isSafeInteger(page) || page < 1 || page > 1000000) throw Error('id')
  signal.throwIfAborted()
  const order = kind === 'userVideosPlayedId' ? 'click' : kind === 'userVideosSavedId' ? 'stow' : 'pubdate'
  const key = mid + '/' + order + '/' + page
  const snapshot = recent(pages, key, 600000)
  if (snapshot && Date.now() - snapshot.time < 30000) return structuredClone(snapshot.result)
  let response: Row
  try {
    response = await biliSigned(
      'space/wbi/arc/search',
      { order, mid, pn: String(page), ps: String(pageSize) },
      signal
    )
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof Error)) throw error
    if (error.message === 'restricted' && [-352, -412, -429].includes(Number(error.cause))) {
      response = { code: error.cause }
    } else {
      if (error.message === 'HTTP 403' || error.message === 'restricted') forget(mid)
      if (!/^HTTP (412|429)$/.test(error.message)) throw error
      response = { code: error.message === 'HTTP 429' ? -429 : -412 }
    }
  }
  signal.throwIfAborted()
  const code = Number(response.code)
  if ([-403, -101, 62012, 62002, 72010002].includes(code)) forget(mid)
  if ([-352, -412, -429].includes(code) || (code === 0 && onFlag(obj(response.data).is_risk))) {
    if (snapshot) {
      const cached = structuredClone(snapshot.result)
      cached.bili = { partial: 'snapshot' }
      return cached
    }
    if (code === -429) throw Error('restricted')
    // The public archive has no favourites sort. Never silently substitute another ordering.
    if (order === 'stow') throw Error('restricted')
    try {
      return await publicUploads(mid, page, order === 'click', signal)
    } catch (error) {
      signal.throwIfAborted()
      if (
        error instanceof Error &&
        (error.message === 'HTTP 403' ||
          (error.message === 'restricted' && ![-352, -412, -429].includes(Number(error.cause))))
      )
        forget(mid)
      if (error instanceof Error && /^HTTP (403|412|429)$/.test(error.message)) throw Error('restricted')
      throw error
    }
  }
  const data = obj(checked(response)),
    paging = obj(data.page)
  if (Number(paging.pn ?? 1) !== page) throw Error('schema page')
  const total = resultCount(paging.count)
  const rows = asRows(obj(data.list).vlist ?? (total === 0 ? [] : undefined))
  if (
    (paging.ps != null && Number(paging.ps) !== pageSize) ||
    rows.length > pageSize ||
    (!rows.length && total != null && total > (page - 1) * pageSize)
  )
    throw Error('schema page')
  const list = await verifiedUploads(rows, mid, signal, false)
  const result: Results = {
    ...list,
    bili: list.songs.length < rows.length ? { partial: 'filtered' } : undefined,
    total,
    more: total != null ? page * pageSize < total : rows.length === pageSize
  }
  if (
    page === 1 &&
    snapshot &&
    (snapshot.result.total !== total || snapshot.result.songs[0]?.id !== list.songs[0]?.id)
  ) {
    for (const id of pages.keys()) if (id.startsWith(mid + '/' + order + '/')) pages.delete(id)
  }
  pages.delete(key)
  if (
    !result.bili &&
    rows.length &&
    total != null &&
    rows.length === Math.min(pageSize, total - (page - 1) * pageSize)
  )
    remember(pages, key, { time: Date.now(), result: structuredClone(result) }, 48)
  return result
}
