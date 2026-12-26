// The desktop and mobile share URLs identify a video, never a fetch target.
export function yinyuetaiVideoId(term: string) {
  const id = (value?: string) => (value && /^[1-9]\d{0,23}$/.test(value) ? value : '')
  const raw = term.trim()
  if (/^\d{16,24}$/.test(raw)) return id(raw)
  const u = URL.parse(raw)
  if (!u || u.username || u.password || u.protocol !== 'https:' || u.port) return ''
  if (u.hostname === 'www.yinyuetai.com' || u.hostname === 'index.yinyuetai.com')
    return id(u.pathname.match(/^\/watch\/(\d+)\/?$/)?.[1])
  if (u.hostname !== 'share.yinyuetai.com' || u.pathname !== '/' || !u.hash.startsWith('#/home?')) return ''
  const ids = new URLSearchParams(u.hash.slice('#/home?'.length)).getAll('id')
  return ids.length === 1 ? id(ids[0]) : ''
}
