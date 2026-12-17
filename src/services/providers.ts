import { requireSource, sourceAdapter } from './sources/registry'
import { type Local } from '../shared/model'

export { body, clean, field, json, names, obj, remoteTrack, rowsOf } from './media/remote'

export function providerResults(key: string, data: unknown): Local[] {
  const decode = sourceAdapter(key)?.decode
  if (!decode) throw Error('source')
  return decode(data)
}
export async function querySource(
  key: string,
  q: string,
  page: number,
  signal: AbortSignal,
  categoryId = ''
) {
  return requireSource(key).search(q, page, signal, categoryId)
}
export async function forumSongs(key: string, text: string) {
  const { forumListings } = await import('./catalogue/forumCatalogue')
  return forumListings(key, text)
}
export const auxiliary = querySource
export async function sourcePage(t: Local, signal: AbortSignal) {
  const adapter = sourceAdapter(t.source)
  const page = pageFor(t)
  return adapter?.resolvePage ? adapter.resolvePage(t, signal, page) : page
}
export function pageFor(t: Local) {
  const id = String(t.remote?.id)
  if (!/^[a-z0-9_-]{1,120}$/i.test(id)) return
  return sourceAdapter(t.source)?.page(t, id)
}
