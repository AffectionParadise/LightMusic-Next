import { get as publicGet } from '../catalogue/catalogue'
import { json, obj, responseBytes } from '../media/remote'
import type { AccountClient } from './sourceAccount'

const referer = 'https://www.bilibili.com/'

// Bind one verified account for the entire operation. Only first-party JSON
// endpoints use this transport. CDN addresses go to the normal media pipeline.
export function biliRequests(client?: AccountClient) {
  if (!client) return { get: publicGet, signed: undefined }
  const get = async (url: string, signal: AbortSignal) => {
    const target = URL.parse(url)
    if (
      !target ||
      target.username ||
      target.password ||
      !(
        (target.origin === 'https://api.bilibili.com' && target.pathname.startsWith('/x/')) ||
        (target.origin === 'https://www.bilibili.com' &&
          target.pathname.startsWith('/audio/music-service-c/web/'))
      )
    )
      throw Error('unsupported')
    client.signal.throwIfAborted()
    signal.throwIfAborted()
    const response = await client.fetch(url, { signal, headers: { Referer: referer } })
    const bytes = await responseBytes(response)
    client.signal.throwIfAborted()
    signal.throwIfAborted()
    return obj(json(bytes.toString('utf8')))
  }
  return { get, signed: { fetch: client.fetch, referer } }
}
