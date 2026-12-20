const numeric = ['NC', 'KW', 'KG', 'MG', 'QS', 'DT']
export function validAlbumId(source: string, id: string) {
  if (numeric.includes(source)) return /^[1-9]\d{0,23}$/.test(id)
  if (source === 'QQ' || source === 'QI') return /^[a-zA-Z0-9_-]{1,80}$/.test(id)
  return source === 'LZ' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(id)
}
export function albumLink(source: string, id: string) {
  if (!validAlbumId(source, id)) return
  switch (source) {
    case 'NC':
      return 'https://music.163.com/#/album?id=' + id
    case 'QQ':
      return 'https://y.qq.com/n/ryqq/albumDetail/' + id
    case 'KW':
      return 'https://www.kuwo.cn/album_detail/' + id
    case 'KG':
      return 'https://www.kugou.com/album/' + id + '.html'
    case 'MG':
      return 'https://music.migu.cn/v5/#/albumDetail?albumId=' + id + '&playlistType=2003'
    case 'QI':
      return 'https://music.91q.com/album/' + id
    case 'DT':
      return 'https://www.duitang.com/album/?id=' + id
    case 'LZ':
      return 'https://www.lizhinb.com/album/' + id + '/'
  }
}
// Normalize links locally. The URL itself is never forwarded to a provider.
export function albumInput(text: string, source: string) {
  const raw = text.trim()
  if (validAlbumId(source, raw)) return { source, id: raw }
  const url = URL.parse(raw)
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return
  const host = url.hostname.replace(/^www\./, '')
  const route = url.hash.startsWith('#/') ? URL.parse(url.hash.slice(1), url.origin) : url
  if (!route || route.origin !== url.origin) return
  const path = route.pathname.replace(/\/$/, '')
  let site = '',
    id: string | undefined
  switch (host) {
    case 'music.163.com':
    case 'y.music.163.com':
      site = 'NC'
      if (/^\/(?:(?:m|share)\/)?album$/.test(path)) id = route.searchParams.get('id') || ''
      break
    case 'y.qq.com':
      site = 'QQ'
      id = path.match(/^\/n\/(?:ryqq\/albumDetail|yqq\/album)\/([\w-]+)(?:\.html)?$/)?.[1]
      break
    case 'kuwo.cn':
      site = 'KW'
      id = path.match(/^\/album_detail\/(\d+)$/)?.[1]
      break
    case 'kugou.com':
      site = 'KG'
      id = path.match(/^\/album\/(\d+)(?:\.html)?$/)?.[1]
      break
    case 'music.migu.cn':
      site = 'MG'
      id =
        path === '/albumDetail'
          ? route.searchParams.get('albumId') || ''
          : path.match(/^\/v3\/music\/album\/(\d+)$/)?.[1]
      break
    case 'music.baidu.com':
      site = 'QI'
      id = path.match(/^\/album\/([1-9]\d{0,23})$/)?.[1]
      break
    case 'music.taihe.com':
    case 'music.91q.com':
      site = 'QI'
      id = path.match(/^\/album\/([\w-]+)$/)?.[1]
      break
    case 'duitang.com':
      site = 'DT'
      if (path === '/album') id = route.searchParams.get('id') || ''
      break
    case 'lizhinb.com':
      site = 'LZ'
      id = path.match(/^\/album\/([\w-]+)$/)?.[1]
      break
  }
  if (id && validAlbumId(site, id)) return { source: site, id }
}
