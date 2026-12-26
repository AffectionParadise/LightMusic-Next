// The protocol owns the remote URL. Only switch the rendition of registered
// artwork, leaving local files and unrelated query parameters alone.
export function largeCover(src?: string) {
  return src && /^light:\/\/art\/[^?#]+(?:\?tile)?$/.test(src) ? src.split('?')[0] + '?large' : src
}
export function tileCover(src?: string) {
  return src && /^light:\/\/art\/(?!avatar-|tile-(?:[A-Z]{2}-)?user-)[^?#]+$/.test(src)
    ? src + '?tile'
    : src
}
// Legacy Kuwo and 5sing entries can use HTTP-only aliases. The same
// paths are served over TLS by their current image hosts.
function secureArtwork(src: string) {
  return src
    .replace(/^(https:\/\/img[1-4])\.kwcdn\.kuwo\.cn(\/star\/)/i, '$1.kuwo.cn$2')
    .replace(/^https:\/\/wsing\.bssdl\.kugou\.com\/([\w.-]+\.jpe?g)$/i, 'https://wsingbssdl.kugou.com/$1')
}

// Row thumbnails keep the provider URL. Grid cards and full-size artwork
// may request larger renditions, always keeping the supplied URL last.
export function artworkCandidates(src: string, large: boolean | 'tile') {
  src = secureArtwork(src)
  if (!large) return [src]
  const u = URL.parse(src)
  if (!u || u.hash || picture(src) !== u.origin + u.pathname) return [src]
  const { hostname: host, pathname: path } = u
  const tile = large === 'tile'
  if (host.endsWith('.music.126.net')) {
    if (u.search === '?param=320y320')
      return [
        ...(tile ? [] : [u.origin + path + '?param=1200y1200']),
        u.origin + path + '?param=500y500',
        src
      ]
    if (!tile && u.search === '?param=640y360') return [u.origin + path + '?param=1280y720', src]
  }
  if (u.search) return [src]

  // Match only the provider's size field. A separator repeats the dimension
  // (e.g. R300x300). Never replace a matching number in an ID or filename.
  const sized = (match: RegExpExecArray | null, max = 1200, card = 500) => {
    if (!match) return [src]
    const [token, prefix, size, separator = ''] = match
    const targets = tile || max === card ? [card] : [max, card]
    const start = u.origin + path.slice(0, match.index) + prefix
    const end = path.slice(match.index + token.length)
    return [
      ...targets
        .filter((n) => n > Number(size))
        .map((n) => start + n + (separator ? separator + n : '') + end),
      src
    ]
  }
  if (/^img\d*\.kuwo\.cn$/.test(host)) {
    if (path.startsWith('/star/userpl')) return sized(/(_)(\d+)(?=\.jpe?g$)/i.exec(path), 700)
    return sized(/^(\/star\/albumcover\/)(\d+)(?=\/[\w./-]+$)/.exec(path), 1000)
  }
  if (host === 'star.kuwo.cn') return sized(/^(\/star\/starheads\/)(\d+)(?=\/)/.exec(path), 1000)
  if (host === 'y.gtimg.cn')
    return sized(/^(\/music\/photo_new\/T00[12]R)(\d+)(x)\2(?=M000[\w-]+\.jpg$)/.exec(path))
  if (host === 'qpic.y.qq.com' && path.startsWith('/music_cover/'))
    return sized(/(\/)([1-9]\d*)$/.exec(path), 1000, 600)
  if (host.endsWith('.kgimg.com') || host.endsWith('.kugou.com'))
    return sized(
      /^(\/(?:stdmusic|mcommon|soft\/collection|uploadpic\/softhead)\/)([1-9]\d*)(?=\/)/.exec(path),
      path.startsWith('/uploadpic/') ? 800 : 1200
    )
  if (host.endsWith('.douyinpic.com'))
    return sized(
      /(~tplv-[\w-]+-resize:)(\d+)(:)\2(?=\.(?:png|jpe?g|webp|image)$)/i.exec(path) ||
        /(~tplv-[\w-]+-qishui:0:)(\d+)(?=\.image$)/.exec(path)
    )

  let original = path
  if (host.endsWith('.xmcdn.com')) {
    const resize = /(!op_type=3&columns=)(\d+)(&rows=)\2(?:&magick=(?:png|jpe?g|webp))?$/.exec(path)
    if (!resize) return [src]
    original = path.slice(0, resize.index)
    const cards = sized(resize, 500)
    if (!tile) return [u.origin + original, ...cards]
    // Some programme images do not offer the 500px transform.
    return cards.length > 1 ? [cards[0], u.origin + original, src] : cards
  } else if (/^vd\d*\.bdstatic\.com$/.test(host)) {
    const poster = /(\.jpe?g)@s_2,w_454,h_256,q_100$/i
    if (!poster.test(path)) return [src]
    const medium = u.origin + path.replace(poster, '$1@s_2,w_960,h_540,q_100')
    return tile ? [medium, src] : [u.origin + path.replace(poster, '$1'), medium, src]
  } else if (host.endsWith('.hdslb.com'))
    original = path.replace(/(\.(?:jpe?g|webp|png))@\d+[wh][\w.-]*$/i, '$1')
  else if (host === 'static.maoercdn.com' || host.endsWith('.missevan.com'))
    original = path.replace(/^\/coversmini\//, '/covers/')
  else if (host.endsWith('.doubanio.com'))
    original = path.replace(/^(\/view\/(?:subject|photo)\/)(?:s|s_ratio_poster|m)\/public\//, '$1l/public/')
  return original === path ? [src] : [u.origin + original, src]
}
// Some artwork CDNs only serve requests from their own public pages.
// Use a fixed origin, never a full profile URL or a caller-supplied value.
export function avatarHeaders(src: string) {
  const host = URL.parse(src)?.hostname
  if (host?.endsWith('.doubanio.com')) return { Referer: 'https://music.douban.com/' }
  if (host === 'www.gggmusic.com' || host === 'www.hifiti.net') return { Referer: 'https://' + host + '/' }
}

// Resolve larger images only when opening a portrait. Leave unknown and
// signed paths untouched and keep the original as the final fallback.
export function avatarCandidates(src: string, original?: string, large = true) {
  const preferred = avatarPicture(original)
  if (!large) return preferred && preferred !== src ? [src, preferred] : [src]
  return [...new Set([...(preferred ? portraitSizes(preferred) : []), ...portraitSizes(src)])]
}

function portraitSizes(src: string) {
  const u = URL.parse(src)
  if (!u || avatarPicture(src) !== src) return [src]
  const { hostname: host, pathname: path } = u
  if (
    host === 'thirdqq.qlogo.cn' &&
    path === '/g' &&
    Number(u.searchParams.get('s')) < 640 &&
    Number(u.searchParams.get('s')) > 0
  )
    u.searchParams.set('s', '640')
  else if (/^pic\d*\.y\.qq\.com$/.test(host) && path.startsWith('/qqmusic/avatar/'))
    u.pathname = path.replace(/\/(?:40|64|90|100|140|300)$/, '/640')
  else if (/^(?:thirdwx|wx|thirdqq)\.qlogo\.cn$/.test(host))
    u.pathname = path.replace(/\/(?:46|64|96|100|132)$/, '/0')
  else if (host.endsWith('.kugou.com') || host.endsWith('.kgimg.com'))
    u.pathname = path
      .replace(/^\/kugouicon\/[1-9]\d*\//, '/kugouicon/0/')
      .replace(/(\.(?:jpe?g|png))_\d+x\d+\.(?:jpe?g|png)$/i, '$1')
  else if (host.endsWith('.doubanio.com')) u.pathname = path.replace(/^\/icon\/u(?=\d)/, '/icon/up')
  else if (host.endsWith('.xmcdn.com')) u.pathname = path.replace(/!op_type=.*$/, '')
  else if (host.endsWith('.hdslb.com')) u.pathname = path.replace(/@[^/]+$/, '')
  if (u.href === src || avatarPicture(u.href) !== u.href) return [src]
  return [u.href, src]
}
// Only classify known raster signatures. Some chart CDNs return PNG or JPEG
// with a generic download MIME type. Never pass arbitrary content through.
export function rasterMime(data: Uint8Array) {
  const matches = (bytes: number[], offset = 0) => bytes.every((b, i) => data[offset + i] === b)
  if (matches([137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png'
  if (matches([255, 216, 255])) return 'image/jpeg'
  if (matches([82, 73, 70, 70]) && matches([87, 69, 66, 80], 8)) return 'image/webp'
}
// A few providers also send paths relative to their own image origin.
export function coverUrl(source: string | undefined, art: unknown) {
  if (typeof art !== 'string') return
  if (source === 'XM' && /^\/?(?:storages|group\d+|audio|sound|album|user|download)\/[\w./!&=~-]+$/i.test(art) && !art.includes('..'))
    return 'https://imagev2.xmcdn.com/' + art.replace(/^\//, '')
  if (source === 'ME' && /^\/?(?:coversmini|covers|dramacovers|sound|avatars|album|fm)\//.test(art))
    return 'https://static.missevan.com/' + art.replace(/^\//, '')
  if (source === 'MG' && art.startsWith('/data/oss/')) return 'https://d.musicapp.migu.cn' + art
  return art
}
// Imported Java collections and live results use the same provider allowlist.
export function picture(value: unknown) {
  // Haokan encodes the image rendition in the path, not query arguments.
  if (
    typeof value === 'string' &&
    /^(?:https?:)?\/\/f7\.baidu\.com\/it\/u=\d{1,12},\d{1,12}&fm=222&app=106&f=(?:JPEG|PNG)$/.test(value)
  )
    return value.replace(/^(?:https?:)?\/\//, 'https://')
  return providerImage(value, false)
}
export function avatarPicture(value: unknown) {
  return providerImage(value, true)
}
const avatarHosts = new Set([
  'himg.bdimg.com',
  'thirdwx.qlogo.cn',
  'thirdqq.qlogo.cn',
  'q.qlogo.cn',
  'wx.qlogo.cn',
  'tvax4.sinaimg.cn'
])
function providerImage(value: unknown, avatar: boolean) {
  if (typeof value !== 'string' || value.length > 1700) return
  const u = URL.parse(
    value
      .replace(/^\/\//, 'https://')
      .replace(/^http:/, 'https:')
      .replace('{size}', '400')
  )
  // QQ playlist feeds also use a shared CDN. Only map its music covers to QQ Music.
  if (u?.hostname === 'p.qpic.cn' && /^\/music_cover\/[\w-]+\/\d+$/.test(u.pathname))
    u.hostname = 'qpic.y.qq.com'
  if (!u || u.protocol !== 'https:' || u.username || u.password || u.port) return
  const { hostname, pathname } = u
  const portrait =
    avatar &&
    (avatarHosts.has(hostname) ||
      (['www.hifiti.net', 'www.gggmusic.com'].includes(hostname) && pathname.startsWith('/upload/avatar/')))
  const namedImage =
    (hostname === 'archive.biliimg.com' && pathname.startsWith('/bfs/archive/')) ||
    (hostname === 'cdn.chatcyf.com' && /^\/static\/[\w./-]+\.(?:jpe?g|png|webp)$/i.test(pathname)) ||
    (hostname === 'pic.hifiti.net' &&
      /^\/upload\/albumcover\/[\w./-]+\.(?:jpe?g|png|webp)$/i.test(pathname))
  if (
    !portrait &&
    !namedImage &&
    !/(^|\.)(music\.126\.net|kgimg\.com|kugou\.com|gtimg\.cn|y\.qq\.com|kuwo\.cn|migu\.cn|missevan\.com|static\.maoercdn\.com|hdslb\.com|xmcdn\.com|lizhinb\.com|doubanio\.com|duitang\.com|dtstatic\.com|91q\.com|img\d{2}\.dmhmusic\.com|yinyuetai\.com|bdstatic\.com|douyinpic\.com)$/i.test(
      hostname
    )
  )
    return
  // 5sing's stock playlist placeholders are not covers and their HTTP-only
  // host cannot be used by the player. Let the normal placeholder render.
  if (
    u.hostname === 'static.5sing.kugou.com' &&
    /^\/public\/images\/app\/(?:SC|NEW)cover@2x\.png$/i.test(u.pathname)
  )
    return
  // QQ uses /g as a lookup endpoint. Its parameters identify the picture.
  // Keep them on this host and route only, never for generic cover URLs.
  if (avatar && u.hostname === 'thirdqq.qlogo.cn' && u.pathname === '/g') {
    const query = new URLSearchParams()
    for (const key of ['b', 'k', 'kti', 's', 't']) {
      const value = u.searchParams.get(key)
      if (value) query.set(key, value)
    }
    if (!query.has('k')) return
    return u.origin + u.pathname + '?' + query
  }
  return secureArtwork(u.origin + u.pathname)
}
