export function libraryRoute(page: string, kind: string, {
  hasCatalogue, covered, saved
}: { hasCatalogue: boolean; covered: boolean; saved: boolean }) {
  const local = page === 'local'
  const queue = page === 'queue'
  const online = page === 'search'
  const download = page === 'downloads'
  const discovering = page === 'discover' || page.startsWith('discover:')
  const isolated = covered || discovering || page === 'annual' || page === 'history'
  // 搜索可以保留上次打开的目录。离开搜索后，该目录不再拥有当前列表的快捷键和引导。
  const showingDetail = online && hasCatalogue
  const catalogSearch = online && kind !== 'music'
  const guidePage = isolated || showingDetail || catalogSearch || saved || download ? '' : page
  return { local, queue, online, download, discovering, isolated, showingDetail, catalogSearch, guidePage }
}
