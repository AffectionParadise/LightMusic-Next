import { AsyncLocalStorage } from 'node:async_hooks'
import { listener, type AccountClient } from './sourceAccount'

// 此范围仅限目录与媒体元数据读取。搜索、公共镜像、解析脚本、重定向和 CDN 传输各自使用独立客户端。
const routes: Record<string, Record<string, RegExp>> = {
  NC: {
    'music.163.com': /^\/(?:api|weapi|eapi)\//,
    'interface.music.163.com': /^\/(?:api|eapi)\//
  },
  QQ: {
    'u.y.qq.com': /^\/cgi-bin\/musicu\.fcg$/,
    'c.y.qq.com': /^\/(?:v8|base|mv)\/fcgi?-bin\//
  },
  KG: {
    'gateway.kugou.com':
      /^\/(?:mcomment|m\.comment\.service|commentmain|openapi|kmr|kmrservicep2|longaudio|v3)\//,
    'mobiles.kugou.com': /^\/api\/v[35]\//,
    'm.kugou.com': /^\/app\/i\/(?:mv|getSongInfo)\.php$/
  },
  KW: {
    'wapi.kuwo.cn': /^\/(?:api|openapi)\//,
    'nplserver.kuwo.cn': /^\/pl\.svc$/,
    'search.kuwo.cn': /^\/r\.s$/,
    'comment.kuwo.cn': /^\/com\.s$/,
    'mobi.kuwo.cn': /^\/mobi\.s$/,
    'kbangserver.kuwo.cn': /^\/ksong\.s$/,
    'qukudata.kuwo.cn': /^\/q\.k$/
  },
  MG: {
    'app.c.nf.migu.cn': /^\/(?:MIGUM[23]\.0|pc|bmw|v1\.0)\//,
    'c.musicapp.migu.cn': /^\/MIGUM2\.0\/v1\.0\/content\//,
    'app.u.nf.migu.cn': /^\/pc\/resource\//
  },
  ME: { 'www.missevan.com': /^\/(?:sound|site|malbum|person|dramaapi|organization|album|user)\// },
  XM: {
    'www.ximalaya.com': /^\/(?:revision|album|sound|radio|m-revision\/page\/track)\//,
    'mobile.ximalaya.com': /^\/(?:album-comment-mobile|radio-first-page-app)\//
  },
  QS: {
    'api.qishui.com': /^\/luna\//,
    // 仅请求固定的官方曲目元数据。由 Chromium 约束 Cookie 域，禁止向点播地址转发 Cookie 请求头。
    'beta-luna.douyin.com': /^\/luna\/h5\/seo_track$/
  },
  QI: { 'music.91q.com': /^\/v1\// },
  FS: {
    '5sing.kugou.com': /^\/\d+\/dj\/\w+\.html$/,
    '5sservice.kugou.com':
      /^\/(?:song\/getsongurl|mv\/(?:play|CommentList)|(?:yc|fc|bz|dynamicSongList)\/comments\/list1)$/
  },
  HK: { 'haokan.baidu.com': /^\/(?:v$|videoui\/|web\/author\/)/ },
  GG: { 'www.gggmusic.com': /^\/(?:thread-\d+(?:-\d+)?\.htm|plugin\/clih_music\/api\/parse_music\.php)$/ },
  HF: { 'www.hifiti.net': /^\/(?:music\/\d+|(?:thread|user)-\d+(?:-\d+)?\.htm)$/ },
  FA: { 'www.chatcyf.com': /^\/(?:radio\/|topics\/\d+\/|wp-admin\/admin-ajax\.php)$/ },
  DT: { 'www.duitang.com': /^\/(?:napi|album)\// },
  DB: {
    'music.douban.com': /^\/(?:subject|musician|people)\//,
    'movie.douban.com': /^\/(?:subject|celebrity)\//,
    'book.douban.com': /^\/subject\//,
    'www.douban.com': /^\/(?:game|people)\//
  },
  LZ: { 'www.lizhinb.com': /^\/(?:(?:live\/)?[\w-]+\/$|api\/v1\/|wp-admin\/admin-ajax\.php$)/ }
}
export function accountReadAllowed(source: string, raw: string) {
  const url = URL.parse(raw)
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !Object.hasOwn(routes, source) ||
    !Object.hasOwn(routes[source], url.hostname)
  )
    return false
  if (url.hostname === 'nplserver.kuwo.cn' && url.searchParams.get('op') !== 'getlistinfo') return false
  if (
    source === 'FA' &&
    url.pathname === '/wp-admin/admin-ajax.php' &&
    url.searchParams.get('action') !== 'hermit'
  )
    return false
  return routes[source][url.hostname].test(url.pathname)
}

type Scope = { source: string; client: AccountClient; user?: string }
const context = new AsyncLocalStorage<Scope | undefined>()
export function readAccount(source: string) {
  const current = context.getStore()
  return current?.source === source ? current : undefined
}

// 整个操作及内嵌元数据请求共用同一账号，避免异步等待期间切换。
export async function withAccountReads<T>(
  source: string | undefined,
  task: () => Promise<T>,
  client?: AccountClient
): Promise<T> {
  const owner = listener(source)
  const selected = client ?? owner?.client
  if (!source || !selected || !Object.hasOwn(routes, source)) return context.run(undefined, task)
  const user = selected === owner?.client ? owner.user.id : undefined
  const verify = () => {
    selected.signal.throwIfAborted()
    if (listener(source) !== owner) throw Error('changed')
  }
  verify()
  const result = await context.run({ source, client: selected, user }, task)
  verify()
  return result
}

const owners = new WeakMap<AccountClient, number>()
let serial = 0
// 缓存键不含用户标识，每次登录使用新命名空间。
export function readKey(source: string, key: string) {
  const client = readAccount(source)?.client
  if (!client) return key
  if (!owners.has(client)) owners.set(client, ++serial)
  return owners.get(client) + ':' + key
}

export function readUser(source: string) {
  const id = readAccount(source)?.user
  return id && /^[1-9]\d{0,23}$/.test(id) ? id : '0'
}

export async function readFetch(url: string, init: RequestInit) {
  const scope = context.getStore()
  if (!scope || !accountReadAllowed(scope.source, url)) return fetch(url, init)
  const { client } = scope
  client.signal.throwIfAborted()
  init.signal?.throwIfAborted()
  const response = await client.fetch(url, { ...init, credentials: 'include', redirect: 'error' })
  client.signal.throwIfAborted()
  init.signal?.throwIfAborted()
  return response
}
