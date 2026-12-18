import { createHash, randomUUID } from 'node:crypto'
import { responseBytes, json, obj } from '../media/remote'
const md5 = (s: string) => createHash('md5').update(s).digest('hex')
// This legacy public directory is HTTP-only. Use the fixed Java URL with numeric
// category IDs, no cookies or user input, no redirects and bounded JSON responses.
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
// Anonymous Android catalogue protocol used by KgReqBuilder.
const signKey = 'OIlwieks28dk2k092lksi2UIkp'
const mid = BigInt('0x' + randomUUID().replaceAll('-', '').slice(0, 26)).toString()
const uuid = randomUUID().replaceAll('-', '')
export function kgClient() {
  const clienttime = Math.floor(Date.now() / 1000),
    appid = 1005,
    clientver = 12569
  const key = md5(appid + signKey + clientver + clienttime)
  return { appid, clientver, clienttime, mid, uuid, key, userid: 0 }
}
export async function kgCatalogue(
  path: string,
  signal: AbortSignal,
  query: Record<string, string> = {},
  data?: unknown,
  router?: string
) {
  const { appid, clientver, userid, clienttime } = kgClient()
  // Anonymous hot_tab returns status 1 but an empty list with the legacy apiver/userid fields.
  const trends = path === '/api/v3/search/hot_tab'
  const params = new URLSearchParams({
    ...query,
    appid: String(appid),
    ...(trends ? {} : { apiver: '20', userid: String(userid) }),
    clientver: trends ? '20489' : String(clientver),
    mid,
    uuid,
    dfid: '-',
    clienttime: String(clienttime)
  })
  if (router === 'trackercdn.kugou.com')
    params.set('key', md5(query.hash + '57ae12eb6890223e355ccfcb74edf70d' + appid + mid + userid))
  params.sort()
  const body = JSON.stringify(data)
  const content = Array.from(params, ([k, v]) => k + '=' + v).join('')
  params.set('signature', md5(signKey + content + (body || '') + signKey))
  // These Java comment endpoints return fields at the root. The legacy
  // song host only serves HTTP. Never follow a redirect or send credentials.
  const rank = path === '/r/v1/rank/topliked' || path === '/r/v1/rank/newest'
  const collection = path === '/m.comment.service/v1/cmtlist'
  const origin = rank
    ? 'http://m.comment.service.kugou.com'
    : path === '/kmr/v1/author/videos'
      ? 'https://openapicdn.kugou.com'
      : 'https://gateway.kugou.com'
  const res = await fetch(origin + path + '?' + params, {
    method: body || collection ? 'POST' : 'GET',
    credentials: 'omit',
    signal,
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/json',
      dfid: '-',
      mid,
      clienttime: String(clienttime),
      ...(trends ? { 'User-Agent': 'Android15-1070-11083-46-0-DiscoveryDRADProtocol-wifi' } : {}),
      ...(router ? { 'x-router': router } : {})
    },
    body
  })
  const r = obj(json((await responseBytes(res)).toString('utf8')))
  if (router === 'trackercdn.kugou.com') return r
  if (r.status === 0 && Number(r.error_code ?? r.errcode) === 20006) throw Error('restricted')
  if (r.status === 0 || Number(r.errcode) > 0) throw Error('schema ' + r.errcode)
  if (rank || collection) return r
  return Array.isArray(r.data) ? { list: r.data, total: r.total } : obj(r.data)
}
