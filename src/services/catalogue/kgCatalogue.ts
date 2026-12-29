import { readAccount, readFetch } from '../integrations/accountReads'
import { listener } from '../integrations/sourceAccount'
import { kugouSession } from '../integrations/kgSession'
import { createHash, randomUUID } from 'node:crypto'
import { responseBytes, json, obj } from '../media/remote'
const md5 = (s: string) => createHash('md5').update(s).digest('hex')
// 旧公开目录仅支持 HTTP。限定 Java 固定地址和数字分类 ID，禁用 Cookie、用户输入和重定向，限制 JSON 大小。
export async function kgSpecial(signal: AbortSignal, sort?: number, category = '', page = 1) {
  if (!/^\d*$/.test(category)) throw Error('schema')
  const query =
    sort == null ? 'is_smarty=1' : 'is_ajax=1&cdn=cdn&t=' + sort + '&c=' + category + '&p=' + page
  const res = await fetch('http://www2.kugou.kugou.com/yueku/v9/special/getSpecial?' + query, {
    signal,
    credentials: 'omit',
    redirect: 'error'
  })
  const data = obj(json((await responseBytes(res)).toString('utf8')))
  if (data.status !== 1) throw Error('schema')
  return data
}
// 沿用 KgReqBuilder 的匿名 Android 目录协议。
const signKey = 'OIlwieks28dk2k092lksi2UIkp'
const mid = BigInt('0x' + randomUUID().replaceAll('-', '').slice(0, 26)).toString()
const uuid = randomUUID().replaceAll('-', '')
export function signKg(params: URLSearchParams, web: boolean, body?: string) {
  params.sort()
  const content = Array.from(params, ([k, v]) => k + '=' + v).join('')
  const salt = web ? 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt' : signKey
  params.set('signature', md5(salt + content + (body || '') + salt))
}
export function kgParamKey(clientver: number, clienttime: number | string) {
  return md5(1005 + signKey + clientver + clienttime)
}
export function kgClient() {
  const clienttime = Math.floor(Date.now() / 1000),
    appid = 1005,
    clientver = 12569
  const key = kgParamKey(clientver, clienttime)
  return { appid, clientver, clienttime, mid, uuid, key, userid: 0 }
}
// 仅包含已记录接口专属服务 ID 的公开目录操作。
const catalogueTid = new Map([
  ['/kmr/v2/audio', '238'],
  ['/kmr/v1/audio/mv', '38'],
  ['/kmr/v2/albums', '255'],
  ['/v1/album_audio/lite', '255'],
  ['/kmr/v1/author/albums', '36'],
  ['/kmr/v3/author', '36'],
  ['/openapi/kmr/v2/audio_group/author', '36'],
  ['/openapi/kmr/v2/rank/audio', '369'],
  ['/openapi/v2/broadcast', '78'],
  ['/longaudio/v2/album_audios', '78']
])
export async function kgCatalogue(
  path: string,
  signal: AbortSignal,
  query: Record<string, string> = {},
  data?: unknown,
  router?: string
) {
  // 显式账号参数仅绑定这些固定网关路由。
  const media =
    (path === '/v5/url' && router === 'trackercdn.kugou.com') ||
    (path === '/v1/get_video_privilege' && router === 'media.store.kugou.com') ||
    (path === '/v2/interface/index' && router === 'trackermv.kugou.com')
  const accountList = path === '/v3/get_list_info' && router === 'pubsongs.kugou.com'
  const replies = !router && ['/mcomment/v1/hot_replylist', '/m.comment.service/v1/hot_replylist', '/m.comment.service/v1/cmtlist'].includes(path)
  const rank = path === '/r/v1/rank/topliked' || path === '/r/v1/rank/newest'
  const scoped = accountList || replies || (rank && !router) ? readAccount('KG') : undefined
  const viewer = media || scoped ? listener('KG') : undefined
  if (scoped && viewer && scoped.client !== viewer.client) throw Error('changed')
  const client = scoped?.client ?? viewer?.client
  const session = client && kugouSession(client)
  if (session && viewer && session.userid !== viewer.user.id) throw Error('changed')
  if (rank && session) {
    router = 'm.comment.service.kugou.com'
    query = { ...query, kugouid: session.userid, clienttoken: session.token }
  }
  if (accountList && session) data = { ...obj(data), userid: Number(session.userid), token: session.token }
  const defaults = kgClient()
  const { appid, clienttime } = defaults
  const mid = session?.mid ?? defaults.mid
  const clientver = session ? 20489 : defaults.clientver
  const userid = session?.userid ?? defaults.userid
  if (session && path === '/v1/get_video_privilege')
    data = {
      ...obj(data),
      mid,
      clientver,
      dfid: session.dfid ?? '-',
      userid: Number(userid),
      token: session.token,
      vip: session.vip ?? 0
    }
  // 匿名 hot_tab 携带旧版 apiver/userid 时会返回状态 1 和空列表。
  const trends = path === '/api/v3/search/hot_tab'
  // 公开 H5 目录采用 MakcRe/KuGouMusicApi 中 util/helper.js 的 signatureWebParams 参数格式。
  const web = [
    '/count/v1/audio/exponent',
    '/ocean/v6/song/rank_data',
    '/kmrservicep2/v2/author',
    '/miniyueku/v1/opern_square/get_home_module_config',
    '/aisinger/v1/proxy/kmr_rank/opus_list'
  ].includes(path)
  const direct =
    path === '/v3/album_audio/related'
      ? 'https://listkmrp3cdnretry.kugou.com'
      : path === '/v2/author_image/audio'
        ? 'https://expendablekmr.kugou.com'
        : path === '/v2/album/audio'
          ? 'https://kmrcdn.service.kugou.com'
          : ''
  const params = new URLSearchParams(
    direct
      ? query
      : {
          ...query,
          appid: String(appid),
          ...(trends || web ? {} : { apiver: '20', userid: String(userid) }),
          clientver: trends ? '20489' : String(clientver),
          mid,
          uuid: session ? '-' : uuid,
          dfid: session?.dfid ?? '-',
          clienttime: String(clienttime)
        }
  )
  if (session) {
    params.set('token', session.token)
    params.delete('vipToken')
    params.delete('vipType')
  }
  if (router === 'trackercdn.kugou.com' || router === 'trackermv.kugou.com')
    params.set('key', md5(query.hash + '57ae12eb6890223e355ccfcb74edf70d' + appid + mid + userid))
  const body = JSON.stringify(data)
  signKg(params, web, body)
  // 访客榜单沿用公开主机，签名请求必须经 HTTPS 网关，即使移动源站仅支持 HTTP。
  const collection = path === '/m.comment.service/v1/cmtlist'
  const thread = path === '/mcomment/v1/hot_replylist' || path === '/m.comment.service/v1/hot_replylist'
  const root = rank || collection || thread || path === '/commentmain/v1/cmtlist'
  const origin = rank && !session
    ? 'http://m.comment.service.kugou.com'
    : path === '/kmr/v1/author/videos'
      ? 'https://openapicdn.kugou.com'
      : 'https://gateway.kugou.com'
  const fetchMedia = client?.fetch ?? readFetch
  const res = await fetchMedia((direct || origin) + path + '?' + params, {
    method: body || collection || thread ? 'POST' : 'GET',
    credentials: 'omit',
    signal,
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/json',
      ...(catalogueTid.has(path) ? { 'kg-tid': catalogueTid.get(path)! } : {}),
      dfid: session?.dfid ?? '-',
      mid,
      clienttime: String(clienttime),
      ...(trends ? { 'User-Agent': 'Android15-1070-11083-46-0-DiscoveryDRADProtocol-wifi' } : {}),
      ...(router ? { 'x-router': router } : {})
    },
    body
  })
  if (res.status >= 300 && res.status < 400) {
    await res.body?.cancel()
    throw Error('restricted')
  }
  const r = obj(json((await responseBytes(res)).toString('utf8')))
  if (viewer && viewer !== listener('KG')) throw Error('changed')
  if (router === 'trackercdn.kugou.com') return r
  const code = Number(r.error_code || r.errcode || r.err_code || r.code || 0)
  if (code === 429 || code === 1002) throw Error('HTTP 429')
  if ([401, 403, 405, 451, 20006, 20010].includes(code)) throw Error('restricted')
  if (Number(r.status) === 0 || (code && code !== 200)) throw Error('schema ' + code)
  if (root) return r
  return Array.isArray(r.data) ? { list: r.data, total: r.total } : obj(r.data)
}
