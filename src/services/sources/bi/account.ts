import { read, write } from './accountRequest'
import { constants, publicEncrypt } from 'node:crypto'
import { renderSVG } from 'uqr'
import { accountAudio } from './accountAudio'
import { accountFeed } from './accountFeed'
import {
  accountAvatar,
  identity,
  type AccountClient,
  type ProviderAccount
} from '../../integrations/sourceAccount'
import { obj, responseBytes } from '../../media/remote'
import { api, numberId } from './common'
import type { AccountRequest } from '../../../shared/sourceAccounts'
import { accountId } from './accountMedia'

const passport = 'https://passport.bilibili.com'
const qr = passport + '/x/passport-login/web/qrcode/'
function refreshTokenOf(value: unknown) {
  const root = obj(value)
  const token = root.refresh_token ?? obj(root.data).refresh_token
  return typeof token === 'string' && /^[\x21-\x7e]{1,4096}$/.test(token) ? token : undefined
}

const refreshPublicKey = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDLgd2OAkcGVtoE3ThUREbio0Eg
Uc/prcajMKXvkCKFCWhJYJcLkcM2DKKcSeFpD/j6Boy538YXnR6VhcuUJOhH2x71
nzPjfdTcqMz7djHum0qSZA0AyCBDABUqCrfNgCiJ00Ra7GmRj+YCK1NJEuewlb40
JNrRuoEUXpabUzGB8QIDAQAB
-----END PUBLIC KEY-----`

async function renew(client: AccountClient) {
  const token = await client.getRefreshToken?.()
  if (!token) throw Error('renewMissingToken')
  const csrf = await client.csrf()
  const info = await readPassport(
    client,
    'x/passport-login/web/cookie/info?csrf=' + encodeURIComponent(csrf),
    'renewInfoRejected'
  )
  if (info.refresh !== true) throw Error('renewUnchanged')
  const timestamp = Number(info.timestamp)
  if (!Number.isSafeInteger(timestamp) || timestamp < 1e12 || timestamp > Date.now() + 60000)
    throw Error('renewTimestampInvalid')
  const correspond = publicEncrypt(
    {
      key: refreshPublicKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256'
    },
    Buffer.from('refresh_' + timestamp)
  ).toString('hex')
  const htmlResponse = await client.fetch('https://www.bilibili.com/correspond/1/' + correspond, {
    signal: client.signal,
    headers: { Referer: 'https://www.bilibili.com/' }
  })
  const html = (await responseBytes(htmlResponse)).toString('utf8')
  const match = /<div[^>]+id=["']1-name["'][^>]*>([^<]{1,256})<\/div>/i.exec(html)
  const refreshCsrf = match?.[1]?.trim()
  if (!refreshCsrf || !/^[\x21-\x7e]{16,256}$/.test(refreshCsrf))
    throw Error('renewChallengeRejected')
  const result = await write(
    client,
    'https://passport.bilibili.com/x/passport-login/web/cookie/refresh',
    { csrf, refresh_csrf: refreshCsrf, source: 'main_web', refresh_token: token },
    'renewRefreshRejected'
  )
  const next = refreshTokenOf(result)
  if (!next) throw Error('renewTokenMissingAfterRefresh')
  const nextCsrf = await client.csrf()
  await write(
    client,
    'https://passport.bilibili.com/x/passport-login/web/confirm/refresh',
    { csrf: nextCsrf, refresh_token: token },
    'renewConfirmRejected'
  )
  await client.setRefreshToken?.(next)
}

function readPassport(client: AccountClient, path: string, failure = 'renewDenied') {
  return read(client, passport + '/' + path, failure)
}

export const account: ProviderAccount = {
  feeds: [
    'suggestedVideos',
    'followingDynamic',
    'recentFollowing',
    'liveFollowing',
    'playlists',
    'collectedPlaylists',
    'audioCollections',
    'watchLater',
    'recentVideos',
    'following',
    'followers',
    'accountStats'
  ],
  async challenge(client) {
    const data = await read(client, qr + 'generate')
    const key = data.qrcode_key
    const url = typeof data.url === 'string' && data.url.length <= 1024 && URL.parse(data.url)
    if (
      typeof key !== 'string' ||
      !/^[\w-]{8,128}$/.test(key) ||
      !url ||
      url.username ||
      url.password ||
      url.hash ||
      ![
        passport + '/h5-app/passport/login/scan',
        'https://account.bilibili.com/h5/account-h5/auth/scan-web'
      ].includes(url.origin + url.pathname) ||
      [...url.searchParams].some(
        ([k, v]) =>
          !['navhide', 'callback', 'qrcode_key', 'from'].includes(k) ||
          ((k !== 'from' || v !== '') && !/^[\w-]{1,128}$/.test(v))
      ) ||
      url.searchParams.getAll('qrcode_key').length !== 1 ||
      url.searchParams.get('qrcode_key') !== key
    )
      throw Error('qrFailed')
    const svg = renderSVG(url.href, { border: 4, ecc: 'M' })
    return {
      image: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
      async check() {
        const result = await read(client, qr + 'poll?qrcode_key=' + key)
        // 登录 Cookie 由分区直接接收，忽略回调网址，确认后仅保存已校验的刷新令牌。
        switch (result.code) {
          case 86101:
            return 'pending'
          case 86090:
            return 'scanned'
          case 86038:
            return 'expired'
          case 0:
            await client.setRefreshToken?.(refreshTokenOf(result))
            return 'confirmed'
          default:
            throw Error('qrFailed')
        }
      }
    }
  },
  async self(client) {
    const me = await read(client, api + 'web-interface/nav')
    if (me.isLogin === false) throw Error('expired')
    const user = identity(accountId(me.mid), me.uname, accountAvatar(me.face))
    if (me.isLogin !== true || !user) throw Error('invalid')
    return user
  },
  renew,
  async logout(client) {
    await write(client, passport + '/login/exit/v2', {
      biliCSRF: await client.csrf(),
      gourl: 'https://www.bilibili.com/'
    })
  },
  async comment(client, _user, action: Extract<AccountRequest, { op: 'comment' }>) {
    if (!action.kind || !['song', 'video'].includes(action.kind)) throw Error('unsupported')
    const type = action.kind === 'video' ? '1' : '14'
    let oid = action.song
    if (action.kind === 'video' && /^BV[a-zA-Z0-9]{1,40}$/.test(oid)) {
      const detail = await read(client, api + 'web-interface/view?bvid=' + oid)
      oid = numberId(detail.aid)
      if (!oid) throw Error('unavailable')
    }
    if (!numberId(oid)) throw Error('changed')
    const csrf = await client.csrf()
    if (!csrf) throw Error('unavailable')
    if ((action.action === 'like' || action.action === 'unlike') && action.comment) {
      await write(client, api + 'v2/reply/action', {
        type,
        oid,
        rpid: action.comment,
        action: action.action === 'like' ? '1' : '0',
        csrf
      })
      return
    }
    if (action.action === 'post' || action.action === 'reply') {
      if (!action.content) throw Error('changed')
      await write(client, api + 'v2/reply/add', {
        type,
        oid,
        ...(action.action === 'reply' && action.comment
          ? { root: action.comment, parent: action.comment }
          : {}),
        message: action.content,
        plat: '1',
        csrf
      })
      return
    }
    if (action.action === 'delete' && action.comment) {
      await write(client, api + 'v2/reply/del', { type, oid, rpid: action.comment, csrf })
      return
    }
    throw Error('unsupported')
  },
  feed: accountFeed,
  ...accountAudio
}
