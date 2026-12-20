import { asRows, get, resultCount, tiles, type Row } from '../../catalogue/catalogue'
import { clean, obj } from '../../media/remote'

export const numeric = /^[1-9]\d{0,19}$/
export async function webData(path: string, signal: AbortSignal) {
  const base = path.startsWith('/') ? 'https://www.ximalaya.com' : 'https://www.ximalaya.com/revision/'
  const reply = await get(base + path, signal)
  if (
    (path.startsWith('/web-glue-server/')
      ? reply.code !== 0
      : reply.ret !== (path.startsWith('/m-revision/') || path.startsWith('/seo-service/') ? 0 : 200)) ||
    obj(reply.data).riskLevel ||
    !reply.data
  )
    throw Error('restricted')
  return reply.data
}
export async function web(path: string, signal: AbortSignal) {
  return obj(await webData(path, signal))
}
// An ancillary panel must not block a valid list or hide cancellation.
export async function optional<T>(signal: AbortSignal, read: (s: AbortSignal) => Promise<T>) {
  try {
    return await read(AbortSignal.any([signal, AbortSignal.timeout(3200)]))
  } catch {
    signal.throwIfAborted()
    return undefined
  }
}
export function uniqueRows(data: unknown, key: (t: Row) => unknown) {
  const ids = new Set<string>()
  return asRows(data).filter((t) => {
    const id = clean(key(t))
    if (!numeric.test(id) || ids.has(id)) return false
    ids.add(id)
    return true
  })
}
export function albums(data: unknown) {
  return tiles(
    'XM',
    'radio',
    uniqueRows(data, (t) => t.albumId ?? t.id),
    (t) => [
      t.albumId ?? t.id,
      t.albumTitle || t.title,
      t.albumUserNickName ||
        t.anchorName ||
        t.anchorNickName ||
        t.nickname ||
        obj(t.anchor).anchorNickName ||
        obj(t.anchor).nickname,
      t.albumCoverPath || t.coverPath || t.cover,
      {
        trackCount: resultCount(t.albumTrackCount ?? t.trackCount ?? t.tracksCount),
        description: clean(t.intro || t.description).slice(0, 400)
      }
    ]
  )
}
