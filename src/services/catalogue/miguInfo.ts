import { mediaItem, mediaRows, obj, rowsOf } from '../media/remote'
import { picture } from '../../shared/picture'
import { get, type Row } from './catalogue'

const base = 'https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do?'
const portraits = new Map<string, string>()

export function miguCover(...fields: unknown[]) {
  for (const field of fields) {
    const images = rowsOf(field)
    const best = images.find((r) => r.imgSizeType === '03')
    for (let url of [field, best?.img || best?.url, ...images.map((r) => r.img || r.url)]) {
      if (typeof url !== 'string') continue
      if (/^\/data\/(?:oss|resource-service\/file-down)\/[\w./-]{1,1024}$/.test(url) && !url.includes('..'))
        url = 'https://d.musicapp.migu.cn' + url
      const cover = picture(url)
      if (cover) return cover
    }
  }
}
export function miguPortrait(id: string) {
  return portraits.get(id)
}

function rememberPortraits(row: Row) {
  for (const [id, artist] of Object.entries(obj(row.singerImg)).slice(0, 30)) {
    if (!/^[1-9]\d{0,22}$/.test(id)) continue
    const url = miguCover(obj(artist).miguImgItems)
    if (!url || new URL(url).search) continue
    portraits.delete(id)
    if (portraits.size >= 200) portraits.delete(portraits.keys().next().value!)
    portraits.set(id, url)
  }
}

// Share only in-flight requests. Cancelling one consumer must not cancel the
// player, a lyric request or another page waiting for the same recording.
const pending = new Map<string, { request: Promise<Row>; abort: AbortController; readers: number }>()
async function resource(query: string, signal: AbortSignal) {
  signal.throwIfAborted()
  let entry = pending.get(query)
  if (!entry) {
    const abort = new AbortController()
    const request = get(base + query, abort.signal).finally(() => {
      if (pending.get(query)?.abort === abort) pending.delete(query)
    })
    entry = { request, abort, readers: 0 }
    pending.set(query, entry)
  }
  const current = entry
  current.readers++
  return new Promise<Row>((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    current.request.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  }).finally(() => {
    if (!--current.readers && pending.get(query) === current) {
      pending.delete(query)
      current.abort.abort()
    }
  })
}

export async function miguResource(
  type: '2' | 'D' | '2002',
  id: string,
  signal: AbortSignal,
  byCopyright = false
) {
  if (!(byCopyright ? /^[a-z0-9_-]{1,120}$/i : /^[1-9]\d{0,22}$/).test(id)) throw Error('id')
  const reply = await resource(
    'resourceType=' + type + (byCopyright ? '&copyrightId=' : '&resourceId=') + id,
    signal
  )
  if (String(reply.code) !== '000000') throw Error('schema')
  const keys = byCopyright
    ? ['copyrightId']
    : type === '2002'
      ? ['singerId']
      : type === 'D'
        ? ['contentId']
        : ['songId', 'contentId']
  const row = mediaRows(reply.resource).find(
    (t) =>
      String(t.resourceType) === type &&
      keys.some((key) => t[key] === id || (Number.isSafeInteger(t[key]) && String(t[key]) === id))
  )
  if (
    !row ||
    (type !== '2002' &&
      (typeof row.copyrightId !== 'string' || !/^[a-z0-9_-]{1,120}$/i.test(row.copyrightId)))
  )
    throw Error('schema id')
  rememberPortraits(row)
  return row
}

export async function miguInfo(id: string, signal: AbortSignal): Promise<Row> {
  if (!/^[a-z0-9_-]{1,120}$/i.test(id)) throw Error('id')
  const r = await resource('copyrightId=' + id + '&resourceType=2', signal)
  if (r.code != null && String(r.code) !== '000000') throw Error('schema')
  const item = mediaItem(r.resource, id, 'copyrightId')
  if (item && (item.resourceType == null || String(item.resourceType) === '2')) {
    if (item.copyrightId === id) rememberPortraits(item)
    return item
  }
  if (Array.isArray(r.resource) && !r.resource.length && /^[1-9]\d{0,22}$/.test(id))
    return miguResource('2', id, signal)
  return {}
}
