import { asRows, get, resultCount, tiles, type Row } from '../../catalogue/catalogue'
import { clean, obj } from '../../media/remote'

export const numeric = /^[1-9]\d{0,19}$/
export async function webData(path: string, signal: AbortSignal) {
  const base = path.startsWith('/') ? 'https://www.ximalaya.com' : 'https://www.ximalaya.com/revision/'
  const reply = await get(base + path, signal)
  if (reply.ret === 407 && path.startsWith('album/v1/getTracksList?')) throw Error('restricted album list')
  // 老版主播专辑和订阅响应可能仅含 data。明确返回失败时，即使附有列表也不得采用。
  const legacy = /^user\/(pub|sub)\?/.test(path) && reply.ret === undefined && reply.code === undefined
  const ok = path.startsWith('/web-glue-server/')
    ? reply.code === 0
    : reply.ret === (path.startsWith('/m-revision/') || path.startsWith('/seo-service/') ? 0 : 200)
  if ((!ok && !legacy) || obj(reply.data).riskLevel || !reply.data) throw Error('restricted')
  return reply.data
}
export async function web(path: string, signal: AbortSignal) {
  return obj(await webData(path, signal))
}
// 辅助面板不能阻塞有效列表或掩盖取消。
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
