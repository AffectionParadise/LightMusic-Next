// Only the large player artwork opts in. Never rewrite a signed URL, an
// artist portrait, an MV still or a host that was not already registered.
export function largeCover(src?: string) {
  return src?.startsWith('light://art/KW-') && !src.includes('?') ? src + '?large' : src
}
// Some Kuwo catalogue URLs still use an HTTP-only alias. The same image
// path is served over TLS by the matching numbered Kuwo image host.
function secureArtwork(src: string) {
  return src.replace(/^(https:\/\/img[1-4])\.kwcdn\.kuwo\.cn(\/star\/)/i, '$1.kuwo.cn$2')
}
export function artworkCandidates(src: string, large: boolean) {
  src = secureArtwork(src)
  const size = /^https:\/\/img\d*\.kuwo\.cn\/star\/albumcover\/(\d+)\/[\w./-]+$/i.exec(src)?.[1]
  if (!large || !size || Number(size) >= 1000) return [src]
  return [
    ...[1000, 500]
      .filter((n) => n > Number(size))
      .map((n) => src.replace('/albumcover/' + size + '/', '/albumcover/' + n + '/')),
    src
  ]
}
// Some portrait CDNs only serve requests from their own public pages.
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
// Imported Java collections and live results use the same provider allowlist.
export function coverUrl(source: string | undefined, art: unknown) {
  if (typeof art !== 'string') return
  if (source === 'XM' && /^\/?(?:storages|group\d+|audio|sound|album|user|download)\/[\w./!&=~-]+$/i.test(art) && !art.includes('..'))
    return 'https://imagev2.xmcdn.com/' + art.replace(/^\//, '')
  return art
}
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
  if (
    !u ||
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    (!(
      avatar &&
      (avatarHosts.has(u.hostname) ||
        (['www.hifiti.net', 'www.gggmusic.com'].includes(u.hostname) &&
          u.pathname.startsWith('/upload/avatar/')))
    ) &&
      !/(^|\.)(music\.126\.net|kgimg\.com|kugou\.com|gtimg\.cn|y\.qq\.com|kuwo\.cn|migu\.cn|missevan\.com|static\.maoercdn\.com|hdslb\.com|xmcdn\.com|lizhinb\.com|doubanio\.com|duitang\.com|dtstatic\.com|91q\.com|img\d{2}\.dmhmusic\.com|yinyuetai\.com|bdstatic\.com|douyinpic\.com)$/i.test(
        u.hostname
      ))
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
