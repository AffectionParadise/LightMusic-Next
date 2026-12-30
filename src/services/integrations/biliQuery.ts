import { json, md5, obj, responseBytes } from '../media/remote'

// 沿用 Java 的 BiReqBuilder，根据当前公开导航响应生成查询签名。
export async function biliSearch(term: string, kind: 'user' | 'mv', page: number, signal: AbortSignal) {
  return biliSigned(
    'web-interface/wbi/search/type',
    { keyword: term, page: String(page), search_type: kind === 'mv' ? 'video' : 'bili_user' },
    signal
  )
}
export async function biliSigned(
  path:
    | 'web-interface/wbi/search/type'
    | 'web-interface/wbi/search/square'
    | 'web-interface/wbi/search/default'
    | 'web-interface/wbi/index/top/feed/rcmd'
    | 'player/wbi/playurl'
    | 'v2/reply/wbi/main'
    | 'space/wbi/arc/search'
    | 'polymer/web-space/home/seasons_series',
  params: Record<string, string>,
  signal: AbortSignal,
  options: {
    fetch?: (url: string, init: RequestInit) => Promise<Response>
    referer?: string
  } = {}
) {
  const base = 'https://api.bilibili.com/x/'
  const referer = options.referer ||
    ((path === 'space/wbi/arc/search' || path === 'polymer/web-space/home/seasons_series') && /^[1-9]\d{0,22}$/.test(params.mid)
      ? 'https://space.bilibili.com/' + params.mid
      : path === 'web-interface/wbi/index/top/feed/rcmd'
        ? 'https://www.bilibili.com/'
        : 'https://search.bilibili.com/')
  const transport = options.fetch ?? fetch
  async function read(path: string) {
    const r = await transport(base + path, {
      signal,
      redirect: 'error',
      ...(options.fetch ? {} : { credentials: 'omit' }),
      headers: {
        Referer: referer,
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 Edg/144.0.0.0'
      }
    })
    return obj(json((await responseBytes(r)).toString('utf8')))
  }
  const nav = await read('web-interface/nav')
  if ([-403, -352, -412, -429].includes(Number(nav.code)))
    throw Error('restricted', { cause: Number(nav.code) })
  const img = obj(obj(nav.data).wbi_img)
  const keys = [img.img_url, img.sub_url]
    .map((url) => String(url).match(/\/([a-z0-9]{32})\.png/)?.[1])
    .join('')
  if (keys.length !== 64) throw Error('schema ' + nav.code)
  const salt = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14,
    39, 12, 38, 41, 13
  ]
    .map((i) => keys[i])
    .join('')
  const args = new URLSearchParams({ ...params, wts: String(Math.floor(Date.now() / 1000)) })
  args.sort()
  const query = args.toString().replaceAll('+', '%20')
  return read(path + '?' + query + '&w_rid=' + md5(query + salt))
}
