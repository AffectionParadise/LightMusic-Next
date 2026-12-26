import { coverUrl } from '../../../shared/picture'
import { cardText } from '../../integrations/accountCards'
import {
  accountAvatar,
  identity,
  type AccountClient,
  type ProviderAccount
} from '../../integrations/sourceAccount'
import { json, obj, responseBytes } from '../../media/remote'
import { albums, numeric } from './web'

const origin = 'https://www.ximalaya.com'
const pageSize = 30
const confirmed = new WeakMap<AccountClient, string>()

async function passport(client: AccountClient, path: string) {
  const response = await client.fetch('https://passport.ximalaya.com/web/qrCode/' + path, {
    signal: client.signal,
    headers: { Referer: origin + '/' }
  })
  if (response.status === 429) throw Error('qrLimited')
  const data = obj(json((await responseBytes(response, 300000)).toString('utf8')))
  client.signal.throwIfAborted()
  return data
}

async function read(client: AccountClient, path: string) {
  client.signal.throwIfAborted()
  const response = await client.fetch(origin + '/revision/' + path, {
    headers: { Referer: origin + '/' },
    signal: client.signal
  })
  if (response.status === 401) throw Error('expired')
  if (!response.ok) throw Error('unavailable')
  const reply = obj(json((await responseBytes(response)).toString('utf8')))
  client.signal.throwIfAborted()
  if (reply.ret === 401 || reply.isNeedLogin === true) throw Error('expired')
  const data = obj(reply.data)
  if (reply.ret !== 200 || data.riskLevel) throw Error('unavailable')
  return data
}

// The first-party site handles login. Only the current-user response can establish identity.
export const account: ProviderAccount = {
  feeds: ['suggestedRadios', 'radios', 'purchasedAlbums'],
  async challenge(client) {
    const { ret, qrId, img } = await passport(client, 'gen?level=L')
    if (
      ret !== 0 ||
      typeof qrId !== 'string' ||
      !/^[a-zA-Z0-9_-]{16,128}$/.test(qrId) ||
      typeof img !== 'string' ||
      !/^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(img)
    )
      throw Error('qrFailed')
    return {
      image: 'data:image/png;base64,' + img,
      async check() {
        const reply = await passport(client, 'check/' + qrId + '/' + Date.now())
        if (reply.ret === 32000) return 'pending'
        if (reply.ret === 32001) return 'expired'
        if (reply.ret !== 0) throw Error('qrFailed')
        if (reply.uid != null) {
          if (!numeric.test(String(reply.uid))) throw Error('qrFailed')
          confirmed.set(client, String(reply.uid))
        }
        return 'confirmed'
      }
    }
  },
  async self(client) {
    const data = await read(client, 'main/getCurrentUser')
    if (data.isLoginBan === true || data.isLogin === false) throw Error('expired')
    const uid = data.uid
    if (!(typeof uid === 'string' || Number.isSafeInteger(uid)) || !numeric.test(String(uid)))
      throw Error('invalid')
    if (confirmed.has(client) && confirmed.get(client) !== String(uid)) throw Error('expired')
    const user = identity(uid, cardText(data.nickname), accountAvatar(coverUrl('XM', data.logoPic)))
    if (!user) throw Error('invalid')
    return user
  },
  async feed(client, user, feed, page) {
    const suggested = feed === 'suggestedRadios'
    const bought = feed === 'purchasedAlbums'
    if (!suggested && !bought && feed !== 'radios') throw Error('unsupported')
    if (suggested && page > 1) return { items: [], more: false }
    const path = suggested
      ? 'my/getRecommendAlbum'
      : 'my/' +
        (bought ? 'getHasBroughtAlbums' : 'getSubscriptionBySubAt') +
        '?pageNum=' +
        page +
        '&pageSize=' +
        pageSize
    const data = await read(client, path)
    if (data.uid != null && String(data.uid) !== user.id) throw Error('changed')
    if (!suggested && data.pageNum != null && Number(data.pageNum) !== page) throw Error('invalid')
    const rows = bought ? data.albumList : data.albumsInfo
    if (!Array.isArray(rows)) throw Error('invalid')
    const size = Number(data.pageSize ?? pageSize)
    if (!Number.isSafeInteger(size) || size < 1 || size > 120 || rows.length > (suggested ? 120 : size))
      throw Error('invalid')
    const items = albums(rows).items.map((album) => ({
      title: album.name,
      entity: { kind: 'radioId' as const, id: album.id },
      subtitle: album.by,
      image: album.image,
      trackCount: album.trackCount,
      plays: album.plays,
      description: album.description
    }))
    const total = Number(data.totalCount)
    const more =
      !suggested &&
      rows.length > 0 &&
      (data.totalCount != null && Number.isSafeInteger(total) && total >= 0
        ? page * size < total
        : rows.length === size)
    return { items, more, missing: rows.length - items.length }
  }
}
