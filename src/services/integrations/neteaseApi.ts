import {
  constants,
  createPublicKey,
  createCipheriv,
  createHash,
  publicEncrypt,
  randomInt
} from 'node:crypto'
import { json, obj, responseBytes } from '../media/remote'

// NcCrypto uses different wire formats for the desktop and web endpoints.
export async function ncEapi(
  path:
    | '/api/v2/resource/comments'
    | '/api/login/token/refresh'
    | '/api/mlog/rcmd/feed/list'
    | '/api/cloudsearch/pc'
    | '/api/song/copyright/rcmd'
    | '/api/link/page/parent/relation/construct/info'
    | '/api/song/enhance/player/url/v1'
    | '/api/song/enhance/download/url/v1'
    | `/api/user/getfolloweds/${string}`,
  payload: Record<string, unknown>,
  signal: AbortSignal,
  transport: (url: string, init: RequestInit) => Promise<Response> = fetch
) {
  const data = JSON.stringify(payload)
  const digest = createHash('md5')
    .update('nobody' + path + 'use' + data + 'md5forencrypt')
    .digest('hex')
  const cipher = createCipheriv('aes-128-ecb', 'e82ckenh8dichen8', null)
  const params = Buffer.concat([
    cipher.update([path, data, digest].join('-36cd479b6b5-'), 'utf8'),
    cipher.final()
  ])
    .toString('hex')
    .toUpperCase()
  const origin =
    path === '/api/v2/resource/comments'
      ? 'https://music.163.com'
      : path === '/api/login/token/refresh'
        ? 'https://interfacepc.music.163.com'
        : 'https://interface.music.163.com'
  const r = await transport(origin + '/e' + path.slice(1), {
    signal,
    redirect: 'error',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      // The public comment feed differs between clients. Match Java's PC feed
      // with non-personal version fields only, without an account or device ID.
      ...(path === '/api/v2/resource/comments' && transport === fetch
        ? { Cookie: 'os=pc; appver=3.1.17.204416; channel=netease; versioncode=140' }
        : {})
    },
    body: 'params=' + params
  })
  const result = obj(json((await responseBytes(r)).toString('utf8')))
  if (path === '/api/login/token/refresh' && [301, 401].includes(Number(result.code)))
    throw Error('expired')
  if ([301, 401, 403, 405, 412, -352].includes(Number(result.code))) throw Error('restricted')
  if (result.code === 429) throw Error('HTTP 429')
  return result
}

const publicKey = Buffer.from(
  'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDgtQn2JZ34ZC28NWYpAUd98iZ37BUrX/aKzmFbt7clFSs6sXqHauqKWqdtLkF2KexO40H1YTX8z2lSgBBOAxLsvaklV8k4cBFK9snQXE9/DDaFt6Rr7iVZMldczhC0JNgTz+SHXT6CBHuX3e9SdB1Ua44oncaTWz7OBGLbCiK45wIDAQAB',
  'base64'
)
function encrypt(data: string, key: string) {
  const cipher = createCipheriv('aes-128-cbc', key, '0102030405060708')
  return Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]).toString('base64')
}
export async function ncWeapi(
  path:
    | 'v3/song/detail'
    | 'w/nuser/account/get'
    | 'login/qrcode/unikey'
    | 'login/qrcode/client/login'
    | 'logout'
    | 'cloudvideo/video/sub'
    | 'cloudvideo/video/unsub'
    | 'v3/discovery/recommend/songs'
    | 'discovery/recommend/songs/history/recent'
    | 'discovery/recommend/songs/history/detail'
    | 'sub/artist/new/works/song/list'
    | 'sub/artist/new/works/mv/list'
    | 'topic/sublist'
    | 'djradio/personalize/rcmd'
    | 'personalized/mv'
    | 'personalized/djprogram'
    | 'digitalAlbum/purchased'
    | 'user/playlist/collect'
    | `v1/user/comments/${string}`
    | 'v1/discovery/recommend/resource'
    | 'v1/radio/get'
    | 'song/like/get'
    | 'song/like'
    | 'song/like/check'
    | 'v1/mv/detail'
    | 'subcount'
    | 'user/level'
    | 'music-vip-membership/front/vip/info'
    | 'play-record/album/list'
    | 'play-record/playlist/list'
    | 'play-record/djradio/list'
    | 'play-record/voice/list'
    | 'radio/trash/add'
    | 'v2/discovery/recommend/dislike'
    | `dj/program/${string}`
    | 'v6/playlist/detail'
    | 'playlist/subscribe'
    | 'playlist/unsubscribe'
    | 'playlist/manipulate/tracks'
    | 'play-record/newvideo/list'
    | 'comment/user/comment/history'
    | 'v1/cloud/get/byids'
    | `${'album' | 'artist' | 'mv' | 'djradio'}/${'sub' | 'unsub'}`
    | 'album/sublist'
    | 'artist/sublist'
    | 'cloudvideo/allvideo/sublist'
    | 'djradio/get/subed'
    | 'v1/cloud/get'
    | 'play-record/song/list'
    | 'single/mybought/song/list'
    | 'resource/comments/add'
    | 'resource/comments/delete'
    | 'v1/resource/comments/reply'
    | 'v1/comment/like'
    | 'v1/comment/unlike'
    | 'mlog/video/convert/id'
    | 'song/enhance/play/mv/url'
    | 'cloudvideo/playurl'
    | 'cloudvideo/v1/video/detail'
    | 'cloudvideo/v1/allvideo/rcmd'
    | 'playlist/subscribers'
    | 'search/suggest/keyword'
    | 'search/suggest/web'
    | 'search/resource/lyric'
    | 'resource/comment/floor/get'
    | 'djradio/v2/get'
    | 'djradio/get/byuser'
    | 'user/playlist'
    | 'v1/play/record'
    | `v1/user/detail/${string}`
    | `user/getfollows/${string}`
    | 'dj/program/byradio'
    | 'discovery/simiArtist'
    | 'discovery/simiMV'
    | 'v1/discovery/simiSong'
    | 'discovery/simiPlaylist',
  payload: Record<string, string | number | boolean>,
  signal: AbortSignal,
  client?: import('./sourceAccount').AccountClient
) {
  const csrf = client && (await client.csrf())
  if (csrf) payload = { ...payload, csrf_token: csrf }
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  const key = Array.from({ length: 16 }, () => alphabet[randomInt(alphabet.length)]).join('')
  const params = encrypt(encrypt(JSON.stringify(payload), '0CoJUm6Qyw8W8jud'), key)
  const reversed = Buffer.concat([Buffer.alloc(112), Buffer.from(key).reverse()])
  const encSecKey = publicEncrypt(
    {
      key: createPublicKey({ key: publicKey, format: 'der', type: 'spki' }),
      padding: constants.RSA_NO_PADDING
    },
    reversed
  ).toString('hex')
  const url =
    'https://music.163.com/weapi/' + path + (csrf ? '?csrf_token=' + encodeURIComponent(csrf) : '')
  const r = await (client?.fetch ?? fetch)(url, {
    method: 'POST',
    body: new URLSearchParams({ params, encSecKey }),
    headers: { Referer: 'https://music.163.com/' },
    redirect: 'error',
    signal
  })
  const data = obj(json((await responseBytes(r)).toString('utf8')))
  if (
    [301, 401, 403, 405, 412, -352].includes(Number(data.code)) ||
    (path === 'v1/play/record' && [-1, -2].includes(Number(data.code)))
  )
    throw Error(client && [301, 401].includes(Number(data.code)) ? 'expired' : 'restricted')
  if (Number(data.code) === 429) throw Error('HTTP 429')
  if (
    (path === 'login/qrcode/unikey' || path === 'login/qrcode/client/login') &&
    (data.code === 8821 || data.code === '8821')
  )
    throw Error('qrVerification')
  if (path === 'login/qrcode/client/login' && [800, 801, 802, 803].includes(Number(data.code))) return data
  if (data.code != null && Number(data.code) !== 200) throw Error('schema ' + data.code)
  return data
}
