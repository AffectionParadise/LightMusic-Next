import { describe, expect, it } from 'vitest'
import { libraryRoute } from '../../src/renderer/src/features/library/libraryRoute'

describe('曲库列表操作归属', () => {
  const retained = { hasCatalogue: true, covered: false, saved: false }
  it.each(['local', 'liked', 'test-list', 'queue'])('保留专辑详情后，%s 重新拥有快捷键和引导', page => {
    const route = libraryRoute(page, 'albumId', retained)
    expect(route.guidePage).toBe(page)
    expect(route.showingDetail).toBe(false)
    expect(route.catalogSearch).toBe(false)
    expect(route.queue).toBe(page === 'queue')
  })
  it('回到搜索页后目录重新接管，普通歌曲列表只有在详情关闭后接管', () => {
    const detail = libraryRoute('search', 'albumId', retained)
    expect(detail).toMatchObject({ guidePage: '', showingDetail: true, catalogSearch: true })
    expect(libraryRoute('search', 'music', retained).guidePage).toBe('')
    const closed = { ...retained, hasCatalogue: false }
    expect(libraryRoute('search', 'music', closed).guidePage).toBe('search')
    expect(libraryRoute('search', 'album', closed).guidePage).toBe('')
  })
  it.each(['history', 'annual', 'discover', 'discover:rank', 'downloads'])('%s 不响应底层列表命令', page => {
    expect(libraryRoute(page, 'music', { ...retained, hasCatalogue: false }).guidePage).toBe('')
  })
  it('账号、演职详情或非歌曲收藏不会把操作传给底层列表', () => {
    expect(libraryRoute('local', 'albumId', { ...retained, covered: true }).isolated).toBe(true)
    expect(libraryRoute('liked', 'albumId', { ...retained, saved: true }).guidePage).toBe('')
  })
})
