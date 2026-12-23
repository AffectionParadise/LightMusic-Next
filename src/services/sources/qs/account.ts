import {
  accountAvatar,
  identity,
  type ProviderAccount,
  type AccountClient
} from '../../integrations/sourceAccount'
import { json, obj, responseBytes } from '../../media/remote'
import { accountTracks } from './accountTracks'

const root = 'https://api.qishui.com'
const app = 'aid=386088'
const iid = '27960026095955'
// Per-route query contracts in SodaMusic-Download 6cbe03fb, server/config/qishui-auth.js.
// Profile and mixed collections take just the app ID.
const pcQuery = new URLSearchParams({
  app_name: 'luna_pc',
  region: 'cn',
  geo_region: 'cn',
  os_region: 'cn',
  sim_region: '',
  iid,
  version_name: '3.7.0',
  version_code: '30070000',
  channel: 'official',
  build_mode: 'master',
  device_platform: 'windows',
  device_type: 'Windows'
})
const pc = (route: string) =>
  '/luna/pc/' + route + '?' + app + (['me', 'me/collection/mixed'].includes(route) ? '' : '&' + pcQuery)
function checkPassport(result: Record<string, unknown>) {
  const reply = obj(result.data)
  const code = Number(reply.error_code ?? result.error_code ?? 0)
  // The same numeric code can have more than one cause. Never forward raw provider text.
  if (code === 7) {
    const reason = String(reply.description ?? result.description ?? '')
    if (/频繁|頻繁|too many|rate.?limit|frequent/i.test(reason)) throw Error('qrLimited')
    throw Error('qrUnconfirmed')
  }
  if (code === 1049) throw Error('qrNotCompleted')
  if (code === 2156) throw Error('qrRejected')
  if (code !== 0 || result.message === 'error') throw Error('qrFailed')
}
async function request(
  client: AccountClient,
  path: string,
  body?: Record<string, unknown> | URLSearchParams
) {
  const res = await client.fetch(root + path, {
    signal: client.signal,
    ...(body
      ? {
          method: 'POST',
          body: body instanceof URLSearchParams ? body.toString() : JSON.stringify(body),
          headers: {
            'Content-Type':
              body instanceof URLSearchParams ? 'application/x-www-form-urlencoded' : 'application/json'
          }
        }
      : {})
  })
  const passport = path.startsWith('/passport/')
  if (passport && res.status === 429) throw Error('qrLimited')
  const data = obj(json((await responseBytes(res)).toString('utf8')))
  if (passport) checkPassport(data)
  const status = obj(data.status_info)
  const codes = [data.status_code, status.status_code, status.error_code, status.code]
  if (codes.some((code) => Number(code) === 1000016)) throw Error('expired')
  if (!passport && codes.some((code) => code != null && code !== 0 && code !== '0')) throw Error('unavailable')
  // Some PC directory responses include status_info and the result array only.
  const directory =
    path.startsWith('/luna/pc/me/') &&
    data.status_code === undefined &&
    data.status_info &&
    typeof data.status_info === 'object' &&
    !Array.isArray(data.status_info)
  if (!passport && data.status_code !== 0 && data.status_code !== '0' && !directory) throw Error('unavailable')
  return data
}
export const account: ProviderAccount = {
  feeds: ['daily', 'familiar', 'likes', 'playlists', 'collection'],
  async challenge(client) {
    const query = 'passport_jssdk_version=2.4.13&passport_jssdk_type=normal&is_from_ttaccountsdk=1&' + app
    const data = obj(
      (await request(client, '/passport/web/get_qrcode/?' + query + '&next=' + encodeURIComponent(root)))
        .data
    )
    const challenge = data.token
    const png = String(data.qrcode || '').replace(/^data:image\/png;base64,/, '')
    if (
      typeof challenge !== 'string' ||
      !challenge ||
      challenge.length > 4096 ||
      png.length > 300000 ||
      !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(png)
    )
      throw Error('invalid')
    const expiry = Number(data.expire_time)
    const expires = expiry > 1e12 ? expiry : expiry > 1e9 ? expiry * 1000 : Date.now() + expiry * 1000
    return {
      image: 'data:image/png;base64,' + png,
      async check() {
        if (expiry > 0 && Date.now() >= expires) return 'expired'
        const result = await request(
          client,
          // Use the public PC adapter's fixed query, never read an installed client's profile.
          '/passport/web/check_qrconnect/?' + query + '&iid=' + iid,
          new URLSearchParams({
            need_logo: 'false',
            need_short_url: 'false',
            is_frontier: 'true',
            token: challenge,
            is_new_login: '1',
            next: root
          })
        )
        const reply = obj(result.data)
        const status = reply.status
        if (status === 'new') return 'pending'
        if (status === 'scanned' || status === 'confirmed') return status
        if (status === 'expired') return 'expired'
        throw Error('qrFailed')
      }
    }
  },
  async self(client) {
    const me = obj((await request(client, pc('me'))).my_info)
    const images = [
      me.thumb_avatar_url,
      me.medium_avatar_url,
      me.large_avatar_url,
      me.avatar_url,
      me.avatar
    ]
    const avatar = accountAvatar(
      ...images.flatMap((image) => {
        const urls = obj(image).urls ?? obj(image).url_list
        return Array.isArray(urls) ? urls.slice(0, 5) : [image]
      })
    )
    return identity(me.id, me.nickname, avatar)
  },
  feed: accountTracks((client, route, body, params) =>
    request(client, pc(route) + (params ? '&' + params : ''), body)
  ),
  async like(client, id, value) {
    if (!/^\d{1,24}$/.test(id)) throw Error('invalid')
    await request(
      client,
      '/luna/me/collection/track' + (value ? '' : '/delete') + '?' + app + '&' + pcQuery,
      {
        track_ids: [id]
      }
    )
  }
}
