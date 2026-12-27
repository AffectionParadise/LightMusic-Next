import { createHash, createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { bindKugou, kugouSession } from '../../integrations/kgSession'
import { authorized, parameters, request, seal, seconds } from './api'
import { register } from './cloud'
import { comment } from '../../integrations/kgComments'
import { feed, feeds, fmFeedback } from './feeds'
import { likes, like, member, resolve } from './likes'
import { signKg } from '../../catalogue/kgCatalogue'
import {
  accountAvatar,
  identity,
  type ProviderAccount,
  type LoginChallenge,
  type AccountClient
} from '../../integrations/sourceAccount'
import { json, obj, responseBytes } from '../../media/remote'

async function challengeRequest(client: AccountClient, mid: string, dfid: string, code?: string) {
  const params = parameters(mid, seconds(), dfid)
  params.set('srcappid', '2919')
  params.set('plat', '4')
  if (code) params.set('qrcode', code)
  else {
    params.set('appid', '1014')
    params.set('type', '1')
    params.set('qrcode_txt', 'https://h5.kugou.com/apps/loginQRCode/html/index.html?appid=1005&')
  }
  return request(client, code ? '/v2/get_userinfo_qrcode' : '/v2/qrcode', params)
}
// The standard client uses the login_token request and a per-request reply key.
// Use the HTTPS gateway. The QR host only handles v2, and the legacy login host lacks valid TLS.
async function renew(client: AccountClient) {
  const session = kugouSession(client)
  const now = Date.now()
  const tag = randomBytes(8).toString('hex')
  const key = createHash('md5').update(tag).digest('hex')
  const encode = (data: object, secret: string, iv: string) => {
    const cipher = createCipheriv('aes-256-cbc', Buffer.from(secret), Buffer.from(iv))
    return Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]).toString('hex')
  }
  const params = parameters(session.mid, Math.floor(now / 1000), session.dfid)
  const body = JSON.stringify({
    dfid: session.dfid ?? '-',
    p3: encode(
      { clienttime: Math.floor(now / 1000), token: session.token },
      '90b8382a1bb4ccdcf063102053fd75b8',
      'f063102053fd75b8'
    ),
    plat: 1,
    t1: 0,
    t2: 0,
    t3: 'MCwwLDAsMCwwLDAsMCwwLDA=',
    pk: seal({ clienttime_ms: now, key: tag }),
    params: encode({}, key, key.slice(-16)),
    userid: Number(session.userid),
    clienttime_ms: now
  })
  signKg(params, false, body)
  const res = await client.fetch('https://gateway.kugou.com/v5/login_by_token?' + params, {
    method: 'POST',
    body,
    signal: client.signal,
    headers: {
      'x-router': 'login.user.kugou.com',
      'Content-Type': 'application/json',
      mid: session.mid,
      clienttime: params.get('clienttime')!,
      dfid: session.dfid ?? '-'
    }
  })
  const result = obj(json((await responseBytes(res)).toString('utf8')))
  const data = obj(result.data)
  if (result.status !== 1 || Number(result.error_code)) throw Error('renewDenied')
  let token = data.token
  if (data.userid != null && String(data.userid) !== session.userid) throw Error('expired')
  if (typeof data.secu_params === 'string' && /^(?:[a-f\d]{32}){1,256}$/i.test(data.secu_params)) {
    const cipher = createDecipheriv('aes-256-cbc', Buffer.from(key), Buffer.from(key.slice(-16)))
    const plain = Buffer.concat([
      cipher.update(Buffer.from(data.secu_params, 'hex')),
      cipher.final()
    ]).toString('utf8')
    const fresh: Record<string, unknown> = plain.startsWith('{') ? obj(json(plain)) : { token: plain }
    if (fresh.userid != null && String(fresh.userid) !== session.userid) throw Error('expired')
    token = fresh.token
  }
  client.signal.throwIfAborted()
  if (typeof token !== 'string' || !token || token.length > 512) throw Error('renewDenied')
  if (token === session.token) throw Error('renewUnchanged')
  session.token = token
}

async function issue(client: AccountClient, mid: string, dfid: string): Promise<LoginChallenge> {
  const result = await challengeRequest(client, mid, dfid)
  const code = result.qrcode
  const png = String(result.qrcode_img ?? '').replace(/^data:image\/png;base64,/, '')
  if (
    typeof code !== 'string' ||
    !code ||
    code.length > 512 ||
    png.length > 300000 ||
    !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(png)
  )
    throw Error('invalid')
  return {
    image: 'data:image/png;base64,' + png,
    refresh: (next) => issue(next, mid, dfid),
    async check() {
      const data = await challengeRequest(client, mid, dfid, code)
      const status = Number(data.status)
      if (status === 0) return 'expired'
      if (status === 1) return 'pending'
      if (status === 2) return 'scanned'
      const userid = String(data.userid),
        token = data.token
      if (
        status !== 4 ||
        !/^([1-9]\d{0,15})$/.test(userid) ||
        !Number.isSafeInteger(Number(userid)) ||
        typeof token !== 'string' ||
        !token ||
        token.length > 512
      )
        throw Error('invalid')
      client.signal.throwIfAborted()
      const confirmed = identity(userid, data.nickname)
      if (!confirmed) throw Error('invalid')
      bindKugou(client, {
        mid,
        dfid,
        userid,
        token,
        name: confirmed.name,
        avatar: accountAvatar(data.pic, data.user_pic, data.avatar, data.headurl)
      })
      return 'confirmed'
    }
  }
}

export const account: ProviderAccount = {
  renew,
  feeds,
  fmFeedback,
  member,
  likes,
  like,
  resolve,
  comment,
  async challenge(client, registerDevice) {
    const mid = createHash('md5').update(randomUUID()).digest('hex')
    const dfid = registerDevice ? await register(client, mid) : '-'
    return issue(client, mid, dfid)
  },
  async self(client) {
    const { params, time, userid, token } = authorized(client)
    const p = seal({ token, clienttime: time })
    const data = await request(client, '/v3/get_my_info', params, 'usercenter.kugou.com', {
      visit_time: time,
      usertype: 1,
      p,
      userid
    })
    const user = obj(data.userinfo ?? data.info ?? data)
    // The QR confirmation binds the numeric ID. Some get_my_info responses omit
    // that field. Require a matching nickname on that same verified session.
    const returned = user.userid ?? user.user_id ?? user.userId ?? user.uid
    const result = identity(returned ?? userid, user.nickname ?? user.nick_name)
    if (
      !result ||
      result.id !== String(userid) ||
      (returned == null && result.name !== kugouSession(client).name)
    )
      throw Error('expired')
    const session = kugouSession(client)
    session.vip = Number(user.vip_type) || 0
    result.avatar =
      accountAvatar(user.pic, user.user_pic, user.userpic, user.avatar, user.headurl, user.picurl) ??
      session.avatar
    return result
  },
  feed
}
