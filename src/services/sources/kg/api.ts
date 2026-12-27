import { constants, publicEncrypt } from 'node:crypto'
import { kugouSession } from '../../integrations/kgSession'
import { KugouMemberError, kugouMemberCooldownMs, type MemberRestriction } from '../../../shared/sourceAccounts'
import { signKg } from '../../catalogue/kgCatalogue'
import { AccountCheckDenied, type AccountClient } from '../../integrations/sourceAccount'
import { json, obj, responseBytes } from '../../media/remote'

// MakcRe/KuGouMusicApi 4fa0ab27, user_detail and login_qr_*.
// Only the platform public key is bundled. No login state survives disconnection.
export const publicKey =
  '-----BEGIN PUBLIC KEY-----\nMIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDIAG7QOELSYoIJvTFJhMpe1s/gbjDJX51HBNnEl5HXqTW6lQ7LC8jr9fWZTwusknp+sVGzwd40MwP6U5yDE27M/X1+UR4tvOGOqp94TJtQ1EPnWGWXngpeIW5GxoQGao1rmYWAu6oi1z9XkChrsUdC6DJE5E221wf/4WLFxwAtRQIDAQAB\n-----END PUBLIC KEY-----'
export const seconds = () => Math.floor(Date.now() / 1000)
export function parameters(mid: string, time: number, dfid = '-') {
  return new URLSearchParams({
    appid: '1005',
    clientver: '20489',
    clienttime: String(time),
    mid,
    dfid,
    uuid: '-'
  })
}
const memberRetry = new WeakMap<AbortSignal, MemberRestriction>()
export async function request(
  client: AccountClient,
  path: string,
  params: URLSearchParams,
  router?: string,
  payload?: Record<string, unknown>
) {
  const memberRequest = path === '/v4/get_list_all_file_v3'
  const blocked = memberRequest && memberRetry.get(client.signal)
  if (blocked && Date.now() < blocked.retryAt) throw new KugouMemberError(blocked)
  const fans = path === '/v2/fans_list' || path === '/v1/friends_list',
    vip = path === '/v1/get_union_vip'
  const web = path === '/v2/qrcode' || path === '/v2/get_userinfo_qrcode'
  const body = payload && JSON.stringify(payload)
  if (!fans) signKg(params, web, body)
  const origin =
    path === '/v2/get_list'
      ? 'https://listenservice.kugou.com'
      : fans
        ? 'https://relationuser.kugou.com'
        : vip
          ? 'https://kugouvip.kugou.com'
          : web
            ? 'https://login-user.kugou.com'
            : 'https://gateway.kugou.com'
  const headers: Record<string, string> = {
    ...(!fans ? { clienttime: params.get('clienttime')!, mid: params.get('mid')! } : {}),
    dfid: params.get('dfid') || '-'
  }
  if (router) headers['x-router'] = router
  if (body) headers['Content-Type'] = 'application/json'
  const res = await client.fetch(origin + path + '?' + params, {
    signal: client.signal,
    headers,
    method: web || vip || path === '/m.comment.service/v1/get_user_like_video' ? 'GET' : 'POST',
    body
  })
  const result = obj(json((await responseBytes(res)).toString('utf8')))
  client.signal.throwIfAborted()
  const errors = [result.error_code, result.err_code, result.errcode]
  // Scope this to the identity check. Other endpoints have separate error codes.
  if (path === '/v3/get_my_info' && result.status === 0 &&
    errors.some((code) => code === 20018 || code === '20018'))
    throw new AccountCheckDenied('unavailable')
  if (memberRequest) {
    for (const value of errors) {
      const code = value === '20028' ? 20028 : value === '34139' ? 34139 : value
      if (code !== 20028 && code !== 34139) continue
      const restriction = { code, retryAt: Date.now() + kugouMemberCooldownMs } satisfies MemberRestriction
      memberRetry.set(client.signal, restriction)
      throw new KugouMemberError(restriction)
    }
  }
  if (result.status !== 1 || errors.some(value => value != null && value !== 0 && value !== '0'))
    throw Error('unavailable')
  return obj(result.data ?? result)
}
export function authorized(client: AccountClient) {
  const session = kugouSession(client)
  const time = seconds()
  const params = parameters(session.mid, time, session.dfid)
  params.set('token', session.token)
  params.set('userid', session.userid)
  params.set('plat', '1')
  return { params, time, userid: Number(session.userid), token: session.token }
}
export function seal(payload: Record<string, unknown>) {
  // The provider accepts exactly one 128-byte block, padded on the right.
  const message = Buffer.from(JSON.stringify(payload))
  if (message.length > 128) throw Error('unavailable')
  const block = Buffer.alloc(128)
  message.copy(block)
  return publicEncrypt({ key: publicKey, padding: constants.RSA_NO_PADDING }, block)
    .toString('hex')
    .toUpperCase()
}

export function gateway(
  client: AccountClient,
  path: string,
  router?: string,
  payload?: Record<string, unknown>,
  query: Record<string, string> = {}
) {
  const { params } = authorized(client)
  params.delete('plat')
  for (const [key, value] of Object.entries(query)) params.set(key, value)
  return request(client, path, params, router, payload)
}
