import { readAccount, readFetch } from './accountReads'
import { setTimeout as delay } from 'node:timers/promises'
import { createHash, randomUUID } from 'node:crypto'
import { json, obj, responseBytes } from '../media/remote'

// 旧匿名接口使用 HTTP。登录态读取限定固定 HTTPS 服务，禁止降级和重定向。
async function request(
  path: string,
  query: URLSearchParams,
  signal: AbortSignal,
  headers?: Record<string, string>
) {
  const secure = readAccount('FS') && path.startsWith('service.5sing.kugou.com/')
  const endpoint = secure ? 'https://5sservice.kugou.com/' + path.slice('service.5sing.kugou.com/'.length) : 'http://' + path
  const r = await readFetch(endpoint + '?' + query, {
    signal,
    redirect: 'error',
    credentials: 'omit',
    headers
  })
  return obj(json((await responseBytes(r)).toString('utf8')))
}

export async function fiveSingSearch(
  term: string,
  kind: 'music' | 'playlist' | 'user',
  page: number,
  signal: AbortSignal
) {
  const query = new URLSearchParams({
    keyword: term,
    sort: '1',
    page: String(page),
    filter: kind === 'user' ? '1' : '0',
    type: { music: '0', playlist: '1', user: '2' }[kind]
  })
  const read = () => request('search.5sing.kugou.com/home/json', query, signal)
  let r = await read()
  // 该接口偶尔返回页码为零且无列表的响应，真正的空搜索会给出 totalPages=0。
  const pending = (result: typeof r) => {
    const info = obj(result.pageInfo)
    return result.list === null && Number(info.cur) === 0 && Number(info.totalPages) > 0 && !result.data
  }
  if (pending(r)) {
    await delay(500, undefined, { signal })
    r = await read()
    if (pending(r)) throw Error('schema')
  }
  if (r.list == null && Number(obj(r.pageInfo).totalPages) < page) return { list: [], more: false }
  const data = Array.isArray(r.list) ? r : obj(r.data)
  if (!Array.isArray(data.list)) throw Error('schema')
  const info = obj(data.pageInfo)
  if (info.cur != null && Number(info.cur) !== page) return { list: [], more: false }
  return { list: data.list, more: info.totalPages == null ? undefined : page < Number(info.totalPages) }
}

export function fiveSingVideoList(page: number, signal: AbortSignal) {
  return request(
    'service.5sing.kugou.com/mv/listNew',
    new URLSearchParams({ type: '3', sortType: '2', pageIndex: String(page), pageSize: '30' }),
    signal
  )
}

const mid = randomUUID().replaceAll('-', '')
export async function fiveSingSound(kind: string, id: string, signal: AbortSignal) {
  if (!/^(yc|fc|bz)$/.test(kind) || !/^\d+$/.test(id)) throw Error('id')
  return signedRequest('song/getsongurl', { songtype: kind, songid: id, version: '6.6.72' }, signal)
}

export function fiveSingComments(kind: string, id: string, page: number, signal: AbortSignal) {
  if (kind === 'video' && /^\d+$/.test(id))
    return signedRequest('mv/CommentList', { mvId: id, page: String(page) }, signal)
  const match = kind === 'playlist' ? /^(?:\d+_)?([a-zA-Z0-9]+)$/.exec(id) : /^(yc|fc|bz)_(\d+)$/.exec(id)
  if (!match) throw Error('id')
  const channel = kind === 'playlist' ? 'dynamicSongList' : match[1]
  return signedRequest(
    channel + '/comments/list1',
    { rootId: match.at(-1)!, page: String(page), limit: '30' },
    signal
  )
}
function signedRequest(path: string, options: Record<string, string>, signal: AbortSignal) {
  const headers = { dfid: '-', mid, clienttime: String(Math.floor(Date.now() / 1000)) }
  const params = new URLSearchParams({
    ...headers,
    uuid: mid,
    appid: '2918',
    clientver: '1000',
    ...options
  })
  params.sort()
  const content = Array.from(params, ([key, value]) => key + '=' + value).join('')
  const key = '5uytoxQewcvIc1gn1PlNF0T2jbbOzRl5'
  params.set(
    'signature',
    createHash('md5')
      .update(key + content + key)
      .digest('hex')
  )
  return request('service.5sing.kugou.com/' + path, params, signal, headers)
}

export async function fiveSingVideo(id: string, signal: AbortSignal) {
  if (!/^\d+$/.test(id)) throw Error('id')
  return request('service.5sing.kugou.com/mv/play', new URLSearchParams({ mvId: id }), signal)
}
