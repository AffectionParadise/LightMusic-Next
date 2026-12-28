// 保留原顺序和对象引用。部分接口无限重复末页，歌单也可能有意重复收录同一首歌。
export function appendPage<T>(previous: T[], incoming: T[], key: (row: T) => string) {
  const seen = new Set(previous.map(key))
  const fresh = incoming.filter((row) => !seen.has(key(row)))
  return fresh.length ? [...previous, ...fresh] : previous
}

// 其他站点继续翻页时，重试仍归原页。
export type MissingPages = Record<string, number[]>
export function missedPages(previous: MissingPages = {}, page: number, sites: string[] = []) {
  let pending = { ...previous }
  // 加载更多会重试整页，单源重试只请求该音源。
  for (const [site, pages] of Object.entries(previous)) {
    if (pages.includes(page) && !sites.includes(site)) pending = restoredPage(pending, site, page)
  }
  for (const site of sites) {
    const pages = pending[site] || []
    if (!pages.includes(page)) pending[site] = [...pages, page]
  }
  return pending
}
export function restoredPage(previous: MissingPages = {}, site: string, page: number) {
  const pending = { ...previous }
  const pages = pending[site]?.filter((n) => n !== page)
  if (pages?.length) pending[site] = pages
  else delete pending[site]
  return pending
}
