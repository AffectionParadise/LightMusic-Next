import type { Entity, Track } from './model'

export interface PlaylistInfo {
  item: Entity
  ownerId?: string
  artists?: Track['credits']
  publicOwner?: import('./comments').CommentAuthor
  tracks?: number
  albums?: number
  videos?: number
  dramas?: number
  fans?: number
  monthListeners?: number
  yearListeners?: number
  saves?: number
  likes?: number
  comments?: number
  shares?: number
  level?: number
  playlists?: number
  radios?: number
  plays?: number
  description?: string
  tags: string[]
  partial?: boolean
  published?: string
  company?: string
  language?: string
}

// Only identifiers are passed to provider adapters. Never request a pasted URL.
export function validPlaylistId(source: string, id: string) {
  if (source === 'BI') return /^(?:ml|(?:series|season)[1-9]\d{0,22}_)?[1-9]\d{0,23}$/.test(id)
  if (source === 'FS') return /^[1-9]\d{0,21}_[a-zA-Z0-9]{1,90}$/.test(id)
  if (source === 'QI') return /^[\w-]{1,100}$/.test(id)
  if (source === 'KG') return /^[a-zA-Z0-9_-]{1,80}$/.test(id)
  if (source === 'QQ' && !Number.isSafeInteger(Number(id))) return false
  return ['NC', 'QQ', 'KW', 'QS', 'MG', 'ME', 'YY'].includes(source) && /^[1-9]\d{0,23}$/.test(id)
}
export interface PlaylistOrigin {
  source: string
  id: string
  /** Original provider, another provider already in this library, or on-disk music. */
  target: string
}

export function playlistOrigin(raw: unknown): PlaylistOrigin | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
  const { source, id, target } = raw as PlaylistOrigin
  if (typeof source !== 'string' || typeof id !== 'string' || !validPlaylistId(source,id) ||
      typeof target !== 'string' || !/^(?:[A-Z]{2}|local)$/.test(target)) return
  return { source, id, target }
}

export function playlistLink(source: string, id: string): string | undefined {
  if (!validPlaylistId(source, id)) return
  switch (source) {
    case 'YY':
      return 'https://www.yinyuetai.com/playlist/' + id
    case 'NC':
      return 'https://music.163.com/#/playlist?id=' + id
    case 'QQ':
      return 'https://y.qq.com/n/ryqq/playlist/' + id
    case 'KG':
      if (/^collection_[\w-]{1,69}$/.test(id))
        return 'https://activity.kugou.com/share/v-a00a45b0/index.html?specialid=0&global_specialid=' + id
      return /^\d+$/.test(id) ? 'https://www.kugou.com/yy/special/single/' + id + '.html' : undefined
    case 'QI':
      return 'https://music.91q.com/songlist/' + id
    case 'KW':
      return 'https://www.kuwo.cn/playlist_detail/' + id
    case 'BI':
      if (id.startsWith('ml')) return 'https://www.bilibili.com/list/' + id
      if (id.includes('_')) return undefined
      return 'https://www.bilibili.com/audio/am' + id
    case 'FS':
      return 'https://5sing.kugou.com/' + id.replace('_', '/dj/') + '.html'
    case 'MG':
      return 'https://music.migu.cn/v5/#/playlist?playlistId=' + id + '&playlistType=ordinary'
  }
}
export function playlistInput(text: string, source: string) {
  const raw = text.trim()
  if (/^am[1-9]\d{0,23}$/.test(raw)) return { source: 'BI', id: raw.slice(2) }
  if (/^ml[1-9]\d{0,23}$/.test(raw)) return { source: 'BI', id: raw }
  if (validPlaylistId(source, raw)) return { source, id: raw }
  const url = URL.parse(raw)
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return
  const host = url.hostname.replace(/^www\./, '')
  const path = url.pathname.replace(/\/$/, '')
  let site = '',
    id: string | undefined
  if (['yinyuetai.com', 'www.yinyuetai.com', 'index.yinyuetai.com'].includes(url.hostname)) {
    site = 'YY'
    id = path.match(/^\/playlist\/(\d+)$/)?.[1]
  } else if (url.hostname === 'share.yinyuetai.com' && !path && url.hash.startsWith('#/plshatre?')) {
    // The public mobile router spells this share page "plshatre".
    const ids = new URLSearchParams(url.hash.slice('#/plshatre?'.length)).getAll('id')
    if (ids.length !== 1) return
    site = 'YY'
    id = ids[0]
  } else if (host === 'music.163.com' || host === 'y.music.163.com') {
    const route = url.hash.startsWith('#/') ? URL.parse(url.hash.slice(1), url.origin) : url
    if (!route || route.origin !== url.origin || !/^\/(?:(?:m|share)\/)?playlist\/?$/.test(route.pathname))
      return
    site = 'NC'
    id = route.searchParams.get('id') || ''
  } else if (host === 'y.qq.com') {
    site = 'QQ'
    id = path.match(
      /^\/(?:n\/ryqq\/playlist|n\/yqq\/playlist|n\/yqq\/playsquare|n\/ryqq\/playsquare)\/(\d+)(?:\.html)?$/
    )?.[1]
    if (path === '/n2/m/share/details/taoge') id = url.searchParams.get('id') || ''
  } else if (host === 'activity.kugou.com' && path === '/share/v-a00a45b0/index.html') {
    const ids = url.searchParams.getAll('global_specialid')
    if (ids.length !== 1 || !/^collection_[\w-]{1,69}$/.test(ids[0])) return
    site = 'KG'
    id = ids[0]
  } else if (host === 'kugou.com' || host === 'm.kugou.com') {
    site = 'KG'
    id = path.match(/^\/(?:yy\/special\/single|plist\/list)\/([\w-]+?)(?:\.html)?$/)?.[1]
  } else if (host === 'kuwo.cn') {
    site = 'KW'
    id = path.match(/^\/playlist_detail\/(\d+)$/)?.[1]
  } else if (host === 'bilibili.com') {
    site = 'BI'
    id = path.match(/^\/audio\/am(\d+)$/)?.[1] || path.match(/^\/list\/(ml\d+)$/)?.[1]
  } else if (host === 'space.bilibili.com' && /^\/\d+\/favlist$/.test(path)) {
    site = 'BI'
    id = 'ml' + (url.searchParams.get('fid') || '')
  } else if (host === 'missevan.com') {
    site = 'ME'
    id = path.match(/^\/(?:album|albumintro)\/(\d+)$/)?.[1]
    if (path === '/sound/album') id = url.searchParams.get('albumid') || ''
  } else if (host === '5sing.kugou.com') {
    site = 'FS'
    const pair = path.match(/^\/(\d+)\/dj\/([a-zA-Z0-9]+)\.html$/)
    if (pair) id = pair[1] + '_' + pair[2]
  } else if (host === 'music.migu.cn') {
    site = 'MG'
    id = path.match(/^\/v3\/music\/playlist\/(\d+)$/)?.[1]
    if (path === '/v5' && url.hash.startsWith('#/')) {
      const route = URL.parse(url.hash.slice(1), url.origin)
      if (!route || route.origin !== url.origin || route.pathname !== '/playlist') return
      const ids = route.searchParams.getAll('playlistId')
      const types = route.searchParams.getAll('playlistType')
      if (ids.length === 1 && types.every(type => type === 'ordinary')) id = ids[0]
    }
  } else if (host === 'music.91q.com' || host === 'music.taihe.com') {
    site = 'QI'
    id = path.match(/^\/(?:songlist|tracklist)\/([\w-]+)$/)?.[1]
  }
  if (id && validPlaylistId(site, id)) return { source: site, id }
}
