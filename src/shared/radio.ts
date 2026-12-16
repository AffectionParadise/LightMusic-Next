const numeric = ['NC', 'XM', 'ME', 'QQ', 'MG', 'DB']

export function validRadioId(source: string, id: string) {
  if (source === 'DB') return /^(?:(?:book|game)_)?[1-9]\d{0,21}$/.test(id)
  return (
    numeric.includes(source) &&
    /^[1-9]\d{0,21}$/.test(id) &&
    (source !== 'QQ' || Number.isSafeInteger(Number(id)))
  )
}

export function radioLink(source: string, id: string) {
  if (!validRadioId(source, id)) return
  if (source === 'NC') return 'https://music.163.com/#/djradio?id=' + id
  if (source === 'XM') return 'https://www.ximalaya.com/album/' + id
  if (source === 'ME') return 'https://www.missevan.com/mdrama/' + id
  if (source === 'DB') {
    if (id.startsWith('book_')) return 'https://book.douban.com/subject/' + id.slice(5) + '/'
    if (id.startsWith('game_')) return 'https://www.douban.com/game/' + id.slice(5) + '/'
    return 'https://movie.douban.com/subject/' + id + '/'
  }
}

// Never send a pasted URL or its tracking parameters to a provider.
export function radioInput(input: string, source: string) {
  const raw = input.trim()
  if (validRadioId(source, raw)) return { source, id: raw }
  const u = URL.parse(raw)
  if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return
  if (u.hostname === 'music.163.com') {
    const r = u.hash.startsWith('#/') ? URL.parse(u.hash.slice(1), u.origin) : u
    if (!r || r.origin !== u.origin || !/^\/(?:m\/)?(?:djradio|radio)\/?$/.test(r.pathname)) return
    const id = r.searchParams.get('id') || ''
    if (validRadioId('NC', id)) return { source: 'NC', id }
    return
  }
  const routes: [string, RegExp, string?][] = [
    ['XM', /^(?:www\.)?ximalaya\.com\/album\/(\d+)\/?$/],
    ['ME', /^(?:www\.)?missevan\.com\/mdrama\/(\d+)\/?$/],
    ['DB', /^movie\.douban\.com\/subject\/(\d+)\/?$/],
    ['DB', /^book\.douban\.com\/subject\/(\d+)\/?$/, 'book_'],
    ['DB', /^www\.douban\.com\/game\/(\d+)\/?$/, 'game_']
  ]
  for (const [site, route, prefix = ''] of routes) {
    const match = route.exec(u.hostname + u.pathname)
    if (match && validRadioId(site, prefix + match[1])) return { source: site, id: prefix + match[1] }
  }
}
