import { type AccountClient, type Subscription } from '../../integrations/sourceAccount'
import { ncWeapi } from '../../integrations/neteaseApi'
import { rowsOf } from '../../media/remote'
import { decode } from './search'
import { valid, size, cards } from './accountCards'

export function call(
  client: AccountClient,
  path: Parameters<typeof ncWeapi>[0],
  params: Parameters<typeof ncWeapi>[1] = {}
) {
  return ncWeapi(path, params, client.signal, client)
}

export async function likes(client: AccountClient, user: { id: string }) {
  const { ids } = await call(client, 'song/like/get', { uid: user.id })
  if (!Array.isArray(ids) || !ids.every(valid) || ids.length > 50000) throw Error('invalid')
  return [...new Set(ids.map(String))]
}

export async function resolve(client: AccountClient, ids: string[]) {
  if (ids.length > size || !ids.every(valid)) throw Error('invalid')
  if (!ids.length) return []
  const data = await call(client, 'v3/song/detail', { c: JSON.stringify(ids.map((id) => ({ id }))) })
  if (!Array.isArray(data.songs)) throw Error('invalid')
  const byId = new Map(rowsOf(data.songs).map((row) => [String(row.id), row]))
  return decode({ result: { songs: ids.filter((id) => byId.has(id)).map((id) => byId.get(id)) } })
}

const savedPaths = {
  albums: 'album/sublist',
  artists: 'artist/sublist',
  videos: 'cloudvideo/allvideo/sublist',
  radios: 'djradio/get/subed'
} as const

export async function saved(client: AccountClient, kind: Subscription['kind'], offset: number) {
  const data = await call(client, savedPaths[kind], { offset, limit: size, total: true })
  return cards(kind === 'radios' ? data.djRadios : data.data, data, offset, false, kind)
}

export async function hasSaved(client: AccountClient, target: Subscription) {
  for (let page = 0; page < 10; page++) {
    const result = await saved(client, target.kind, page * size)
    if (
      result.items.some(
        (item) => 'target' in item && item.target?.id === target.id && !!item.target.clip === !!target.clip
      )
    )
      return true
    if (result.missing) throw Error('uncertain')
    if (!result.more) return false
  }
  throw Error('limit')
}
