// The desktop and mobile share URLs identify a video, never a fetch target.
export function yinyuetaiVideoId(term: string) {
  const id = (value?: string) => (value && /^[1-9]\d{0,23}$/.test(value) ? value : '')
  const raw = term.trim()
  if (/^\d{16,24}$/.test(raw)) return id(raw)
  const u = URL.parse(raw)
  if (!u || u.username || u.password || u.protocol !== 'https:' || u.port) return ''
  if (['yinyuetai.com', 'www.yinyuetai.com', 'index.yinyuetai.com'].includes(u.hostname))
    return id(u.pathname.match(/^\/watch\/(\d+)\/?$/)?.[1])
  if (u.hostname !== 'share.yinyuetai.com' || u.pathname !== '/' || !u.hash.startsWith('#/home?')) return ''
  const ids = new URLSearchParams(u.hash.slice('#/home?'.length)).getAll('id')
  return ids.length === 1 ? id(ids[0]) : ''
}

export const websiteChannels = {
  '韩语 · 官网会话': '6998475633361805312',
  '音悦人 · 官网会话': '7005423896983887872'
} as const
export function channelUrl(tag: string) {
  if (Object.hasOwn(websiteChannels, tag))
    return 'https://www.yinyuetai.com/channel/' + websiteChannels[tag as keyof typeof websiteChannels]
}
export function publicPlaylistId(url: string) {
  return /^https:\/\/www\.yinyuetai\.com\/playlist\/([1-9]\d{0,23})$/.exec(url)?.[1]
}
export function websiteReadAllowed(
  page: string,
  { url, method, resourceType }: { url: string; method: string; resourceType: string }
) {
  const u = URL.parse(url)
  if (
    !u ||
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    (method !== 'GET' && !(resourceType === 'xhr' && method === 'OPTIONS'))
  )
    return false
  if (resourceType === 'mainFrame')
    return page === url && Object.keys(websiteChannels).some((tag) => channelUrl(tag) === page)
  if (resourceType === 'script' || resourceType === 'stylesheet' || resourceType === 'font')
    return (
      (u.hostname === 'webcdn.yinyuetai.com' && u.pathname.startsWith('/_nuxt/')) ||
      (u.hostname === 'www.yinyuetai.com' && u.pathname.startsWith('/js/'))
    )
  return (
    resourceType === 'xhr' &&
    u.hostname === 'video-api.yinyuetai.com' &&
    (u.pathname === '/video/explore/channels' ||
      (u.pathname === '/video/explore/channelPlaylists' &&
        u.searchParams.getAll('channelId').length === 1 &&
        page === 'https://www.yinyuetai.com/channel/' + u.searchParams.get('channelId')))
  )
}
