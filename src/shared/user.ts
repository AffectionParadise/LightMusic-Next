const paths: Record<string, string> = {
  NC: 'https://music.163.com/#/user/home?id=',
  QQ: 'https://y.qq.com/n/ryqq/profile/',
  ME: 'https://www.missevan.com/',
  XM: 'https://www.ximalaya.com/zhubo/',
  BI: 'https://space.bilibili.com/',
  DT: 'https://www.duitang.com/people/?user_id=',
  DB: 'https://www.douban.com/people/',
  HK: 'https://haokan.baidu.com/author/',
  FS: 'https://5sing.kugou.com/',
  HF: 'https://www.hifiti.net/user/thread/',
  GG: 'https://www.gggmusic.com/user-'
}
export function validUserId(source: string, id: string) {
  if (!Object.hasOwn(paths, source)) return false
  if (source === 'HF' && /^singer_[1-9]\d{0,19}$/.test(id)) return true
  // QQ Music encrypted UINs may have one or two trailing padding characters.
  if (source === 'QQ') return id.length <= 100 && /^[\w-]+\*{0,2}$/.test(id) && !/^0+\*{0,2}$/.test(id)
  if (['HK', 'DB'].includes(source)) return /^[a-zA-Z0-9_-]{1,100}$/.test(id) && !/^0+$/.test(id)
  return /^[1-9]\d{0,19}$/.test(id)
}
export function userLink(source: string, id: string) {
  if (!validUserId(source, id)) return
  if (source === 'HF' && id.startsWith('singer_')) return 'https://www.hifiti.net/singer/' + id.slice(7)
  const suffix =
    source === 'GG' ? '.htm' : source === 'FS' ? '/default.html' : ['ME', 'DB'].includes(source) ? '/' : ''
  return paths[source] + id + suffix
}

// Persist only canonical IDs. Query strings and hash routing stay local.
export function userInput(input: string, source: string) {
  let raw = input.trim()
  if (source === 'HF') raw = raw.replace(/^singer:/, 'singer_')
  if (validUserId(source, raw)) return { source, id: raw }
  const url = URL.parse(raw)
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return
  const host = url.hostname
  function key(site: string, id?: string | null) {
    if (id && validUserId(site, id)) return { source: site, id }
  }
  if (host === 'music.163.com') {
    const u =
      url.pathname === '/' && url.hash.startsWith('#/') ? URL.parse(url.hash.slice(1), url.origin) : url
    if (
      u?.origin === url.origin &&
      /^\/(?:m\/)?user\/home\/?$/.test(u.pathname) &&
      u.searchParams.getAll('id').length === 1
    )
      return key('NC', u.searchParams.get('id'))
    return
  }
  if (
    host === 'www.duitang.com' &&
    /^\/people\/?$/.test(url.pathname) &&
    url.searchParams.getAll('user_id').length === 1
  )
    return key('DT', url.searchParams.get('user_id'))
  const patterns: [string, RegExp][] = [
    ['BI', /^space\.bilibili\.com\/(\d+)(?:\/(?:video|audio))?\/?$/],
    ['FS', /^5sing\.kugou\.com\/(\d+)(?:\/default\.html|\/)?$/],
    ['QQ', /^y\.qq\.com\/n\/ryqq\/profile\/([\w-]+\*{0,2})\/?$/],
    ['ME', /^www\.missevan\.com\/(\d+)\/?$/],
    ['XM', /^www\.ximalaya\.com\/zhubo\/(\d+)\/?$/],
    ['DB', /^(?:www|music|movie)\.douban\.com\/people\/([\w-]+)\/?$/],
    ['DT', /^www\.duitang\.com\/people\/(\d+)\/?$/],
    ['HK', /^haokan\.baidu\.com\/author\/([\w-]+)\/?$/],
    ['GG', /^www\.gggmusic\.com\/user-(\d+)\.htm$/],
    ['HF', /^www\.hifiti\.net\/(?:user\/thread\/(\d+)\/?|user-(\d+)\.htm)$/],
    ['HF', /^www\.hifiti\.net\/singer\/(\d+)\/?$/]
  ]
  for (const [site, regex] of patterns) {
    const m = (host + url.pathname).match(regex)
    if (m)
      return key(
        site,
        site === 'HF' && url.pathname.startsWith('/singer/') ? 'singer_' + m[1] : m[1] || m[2]
      )
  }
}
