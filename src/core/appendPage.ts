// Keep the original order and object identities. Some APIs repeat their last
// page indefinitely, while a playlist may intentionally contain duplicates.
export function appendPage<T>(previous: T[], incoming: T[], key: (row: T) => string) {
  const seen = new Set(previous.map(key))
  const fresh = incoming.filter((row) => !seen.has(key(row)))
  return fresh.length ? [...previous, ...fresh] : previous
}

// Keep retries with their original page even when other sites keep scrolling.
export type MissingPages = Record<string, number[]>
export function missedPages(previous: MissingPages = {}, page: number, sites: string[] = []) {
  let pending = { ...previous }
  // The load-more button retries a whole page, unlike a single-source retry.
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
