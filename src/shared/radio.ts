import { fmId } from './ximalaya'

const numeric = ['NC', 'XM', 'ME', 'QQ', 'MG', 'DB']

export function validRadioId(source: string, id: string) {
  if (source === 'XM' && fmId.test(id)) return true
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
  if (source === 'XM') return 'https://www.ximalaya.com/' + (fmId.test(id) ? 'radio/' + id.slice(3) : 'album/' + id)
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
    ['XM', /^(?:www\.)?ximalaya\.com\/radio\/(\d+)\/?$/, 'fm_'],
    ['XM', /^(?:www\.)?ximalaya\.com\/album\/(\d+)(?:\.xml)?\/?$/],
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

// Bare numbers can be programme titles. Use an explicit ID prefix for direct lookup.
export function programInput(input: string, source: string) {
  const raw = input.trim()
  const key = /^id:([1-9]\d{0,19})$/i.exec(raw)
  if (key && (source === 'NC' || source === 'XM' || source === 'ME')) return { source, id: key[1] }
  const u = URL.parse(raw)
  if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return
  if (u.hostname === 'music.163.com') {
    const route = u.hash.startsWith('#/') ? URL.parse(u.hash.slice(1), u.origin) : u
    if (!route || route.origin !== u.origin || !/^\/(?:m\/)?program\/?$/.test(route.pathname)) return
    const ids = route.searchParams.getAll('id')
    if (ids.length === 1 && /^[1-9]\d{0,19}$/.test(ids[0])) return { source: 'NC', id: ids[0] }
    return
  }
  if (/^(?:www\.|m\.)?ximalaya\.com$/.test(u.hostname)) {
    const match = /^\/sound\/([1-9]\d{0,19})\/?$/.exec(u.pathname)
    if (match) return { source: 'XM', id: match[1] }
  }
  if (/^(?:www\.|m\.)?missevan\.com$/.test(u.hostname)) {
    const ids = u.searchParams.getAll('id')
    const id =
      /^\/sound\/player\/?$/.test(u.pathname) && ids.length === 1
        ? ids[0]
        : /^\/sound\/(\d+)\/?$/.exec(u.pathname)?.[1]
    if (id && /^[1-9]\d{0,19}$/.test(id)) return { source: 'ME', id }
  }
}

// A history entry keeps the provider, but never a shared URL's query parameters.
export function programLink({ source, id }: { source: string; id: string }) {
  if (source === 'NC') return 'https://music.163.com/#/program?id=' + id
  return source === 'XM'
    ? 'https://www.ximalaya.com/sound/' + id
    : 'https://www.missevan.com/sound/player?id=' + id
}
