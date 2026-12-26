import { json, obj, responseBytes } from '../media/remote'
import { cardText } from './accountCards'
import { identity, type AccountClient } from './sourceAccount'

export const accountId = (id: unknown) =>
  (typeof id === 'string' || Number.isSafeInteger(id)) && /^[1-9]\d{0,19}$/.test(String(id))
    ? String(id)
    : undefined

export function websiteOwner(id: unknown, name: unknown) {
  const owner = identity(accountId(id), cardText(name))
  if (!owner) throw Error('invalid')
  return owner
}

export async function accountBody(client: AccountClient, url: string, referer?: string) {
  client.signal.throwIfAborted()
  const response = await client.fetch(url, {
    signal: client.signal,
    headers: referer ? { Referer: referer } : {}
  })
  if (response.status === 401) throw Error('expired')
  if (!response.ok) throw Error('unavailable')
  const data = (await responseBytes(response, 4194304)).toString('utf8')
  client.signal.throwIfAborted()
  return data
}

export async function accountJson(client: AccountClient, url: string, referer?: string) {
  return obj(json(await accountBody(client, url, referer)))
}
