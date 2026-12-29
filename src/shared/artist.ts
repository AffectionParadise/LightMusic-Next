const numeric = ['NC', 'KG', 'KW', 'MG', 'ME', 'QS', 'DB']
export function validArtistId(source: string, id: string) {
  // 新版人物页与旧版影人页使用两套编号，不能直接替换 URL 中的数字。
  if (source === 'DB' && /^personage_[1-9]\d{0,23}$/.test(id)) return true
  if (source === 'ME' && /^org_[1-9]\d{0,23}$/.test(id)) return true
  if (numeric.includes(source)) return /^[1-9]\d{0,23}$/.test(id)
  return (source === 'QQ' || source === 'QI') && /^[a-zA-Z0-9_-]{1,80}$/.test(id)
}
export function artistLink(source: string, id: string) {
  if (!validArtistId(source, id)) return
  switch (source) {
    case 'NC':
      return 'https://music.163.com/#/artist?id=' + id
    case 'KG':
      return 'https://www.kugou.com/singer/' + id + '.html'
    case 'MG':
      return 'https://music.migu.cn/v5/#/singerDetail?id=' + id
    case 'KW':
      return 'https://www.kuwo.cn/singer_detail/' + id
    case 'QQ':
      return 'https://y.qq.com/n/ryqq/singer/' + id
    case 'QI':
      return 'https://music.91q.com/artist/' + id
    case 'ME':
      return id.startsWith('org_') ? undefined : 'https://www.missevan.com/seiy/' + id
    case 'DB':
      if (id.startsWith('personage_')) return 'https://www.douban.com/personage/' + id.slice(10) + '/'
      return 'https://movie.douban.com/celebrity/' + id + '/'
  }
}
export function artistInput(input: string, source: string) {
  const raw = input.trim()
  if (validArtistId(source, raw)) return { source, id: raw }
  const url = URL.parse(raw)
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return
  const route = url.hash.startsWith('#/') ? URL.parse(url.hash.slice(1), url.origin) : url
  if (!route || route.origin !== url.origin) return
  const path = route.pathname.replace(/\/$/, '')
  let site = '',
    id: string | undefined
  switch (url.hostname.replace(/^www\./, '')) {
    case 'music.163.com':
      site = 'NC'
      if (path === '/artist' || path === '/m/artist') id = route.searchParams.get('id') || ''
      break
    case 'kugou.com':
      site = 'KG'
      id = path.match(/^\/singer\/(\d+)\.html$/)?.[1]
      break
    case 'music.migu.cn':
      site = 'MG'
      id = path.match(/^\/v3\/music\/artist\/(\d+)(?:\/(?:album|song))?$/)?.[1]
      if (path === '/singerDetail') {
        const ids = [...route.searchParams.getAll('id'), ...route.searchParams.getAll('singerId')]
        if (ids.length === 1) id = ids[0]
      }
      break
    case 'kuwo.cn':
      site = 'KW'
      id = path.match(/^\/singer_detail\/(\d+)$/)?.[1]
      break
    case 'y.qq.com':
      site = 'QQ'
      id = path.match(/^\/n\/ryqq\/singer\/([\w-]+)$/)?.[1]
      break
    case 'music.baidu.com':
      site = 'QI'
      id = path.match(/^\/artist\/([1-9]\d{0,23})$/)?.[1]
      break
    case 'music.taihe.com':
    case 'music.91q.com':
      site = 'QI'
      id = path.match(/^\/artist\/([\w-]+)$/)?.[1]
      break
    case 'missevan.com':
      site = 'ME'
      id = path.match(/^\/seiy\/(\d+)$/)?.[1]
      break
    case 'douban.com':
    case 'm.douban.com': {
      const person = path.match(/^\/personage\/(\d+)(?:\/creations)?$/)?.[1]
      if (person) {
        site = 'DB'
        id = 'personage_' + person
      }
      break
    }
    case 'movie.douban.com':
      site = 'DB'
      id = path.match(/^\/celebrity\/(\d+)$/)?.[1]
      break
  }
  if (id && validArtistId(site, id)) return { source: site, id }
}
