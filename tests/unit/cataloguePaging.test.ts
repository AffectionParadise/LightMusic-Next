import { expect, it, vi } from 'vitest'
import {
  CataloguePaging,
  reconcileCollectionDirectory,
  restoreCataloguePage
} from '../../src/renderer/src/features/catalogue/cataloguePaging'
import {
  catalogueError,
  emptyCatalogue,
  finishPreview,
  kugouFilters,
  lookupNotice
} from '../../src/renderer/src/features/catalogue/catalogueResponse'
import type { Result } from '../../src/renderer/src/features/catalogue/catalogueResult'
import type { SearchPage } from '../../src/shared/lookup'
import type { Bridge } from '../../src/shared/model'

const song = { id: 'KG_1', source: 'KG', title: '甲', artist: '', album: '', duration: 2, format: 'wav' }
const result: Result = {
  kind: 'lyricSearch',
  term: '甲',
  name: '甲',
  items: [],
  songs: [song],
  source: 'ALL',
  page: 2,
  y: 8,
  originalOrder: true,
  ended: ['QQ'],
  failed: ['NC'],
  pending: { NC: [1, 2] },
  issues: { NC: 'timeout' },
  more: true
}
const response: SearchPage = {
  items: [],
  songs: [{ ...song, id: 'NC_2', source: 'NC' }],
  failed: [],
  ended: ['NC'],
  responded: 1,
  issues: {},
  more: false
}
function delayed() {
  let resolve!: (value: SearchPage) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<SearchPage>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

it('按来源依次补缺页，保留排序与其他来源的游标，最后一页补齐才清除错误', async () => {
  const lookup = vi.fn<Bridge['lookup']>().mockResolvedValue(response)
  const discover = vi.fn<Bridge['discover']>()
  const pages = new CataloguePaging({ lookup, discover })
  const first = await pages.retry(pages.begin(), result, 'NC', () => 51)
  expect(lookup).toHaveBeenCalledWith({
    kind: result.kind,
    term: result.term,
    originalOrder: true,
    source: 'NC',
    page: 1,
    retry: true,
    category: undefined
  })
  expect(first?.next).toMatchObject({
    y: 51,
    page: 2,
    failed: ['NC'],
    pending: { NC: [2] },
    issues: { NC: 'timeout' },
    ended: ['QQ']
  })
  const last = await pages.retry(pages.begin(), first!.next, 'NC', () => 90)
  expect(lookup.mock.calls[1][0].page).toBe(2)
  expect(last?.next).toMatchObject({ y: 90, page: 2, failed: [], pending: {}, ended: ['QQ', 'NC'] })
  expect(last?.next.issues).toEqual({})
  expect(last?.next.songs).toHaveLength(2)
  expect(result.pending).toEqual({ NC: [1, 2] })
  expect(result.issues).toEqual({ NC: 'timeout' })
  expect(discover).not.toHaveBeenCalled()
})

it('重试失败不吃掉缺口，其他来源仍可重试，旧页不会重启已耗尽的来源', () => {
  expect(() => restoreCataloguePage(result, 'NC', 1, { ...response, failed: ['NC'] }, 0)).toThrow(
    'unavailable'
  )
  const from = {
    ...result,
    more: false,
    ended: ['NC', 'QQ'],
    pending: { NC: [1], QQ: [2] },
    issues: { NC: 'timeout', QQ: 'network' }
  }
  const recovered = restoreCataloguePage(from, 'NC', 1, { ...response, more: true }, 28)
  expect(recovered).toMatchObject({ more: false, ended: ['NC', 'QQ'], failed: ['QQ'], y: 28 })
  expect(recovered.issues).toEqual({ QQ: 'network' })
  const latest = restoreCataloguePage(from, 'NC', 2, { ...response, more: true }, 8)
  expect(latest.more).toBe(true)
  expect(latest.ended).toEqual(['QQ'])
})

it.each(['resolve', 'reject'] as const)('同一页只发一次，切回相同对象后忽略过期的 %s', async (action) => {
  const old = delayed(),
    fresh = delayed()
  const lookup = vi
    .fn<Bridge['lookup']>()
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(fresh.promise)
  const pages = new CataloguePaging({ lookup, discover: vi.fn() })
  const top = vi.fn(() => 65)
  const first = pages.append(result, 3, top)
  await expect(pages.append(result, 3, top)).resolves.toBeUndefined()
  expect(lookup).toHaveBeenCalledTimes(1)
  pages.begin()
  const returned = pages.append(result, 3, top)
  if (action === 'resolve') old.resolve(response)
  else old.reject(Error('unavailable'))
  await expect(first).resolves.toBeUndefined()
  expect(top).not.toHaveBeenCalled()
  await expect(pages.append(result, 3, top)).resolves.toBeUndefined()
  expect(lookup).toHaveBeenCalledTimes(2)
  fresh.resolve(response)
  expect((await returned)?.next).toMatchObject({ page: 3, y: 65, batches: 3 })
  expect(top).toHaveBeenCalledOnce()
})

it('关闭后补页结果不能读取当前滚动位置，当前尾页失败保留可重试错误', async () => {
  const pending = delayed()
  const discover = vi
    .fn<Bridge['discover']>()
    .mockReturnValueOnce(pending.promise)
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({ songs: [], items: [], more: false })
  const pages = new CataloguePaging({ lookup: vi.fn(), discover })
  const list = { ...result, source: 'NC', ended: undefined, programCategory: '栏目' }
  const top = vi.fn(() => 0)
  const retry = pages.retry(pages.begin(), list, 'NC', top, true)
  pages.begin()
  pending.resolve(response)
  expect(await retry).toBeUndefined()
  expect(top).not.toHaveBeenCalled()
  expect(discover).toHaveBeenCalledWith(list.kind, list.term, 1, 'NC', true, {
    category: '栏目',
    fromPlayer: true
  })
  await expect(pages.append(list, 2, top)).rejects.toThrow('offline')
  expect((await pages.append(list, 2, top))?.next?.more).toBe(false)
})

const collections: Result = {
  kind: 'userCollectionsId', source: 'BI', term: '77', name: '合集与系列', songs: [], page: 1, y: 43,
  items: Array.from({ length: 20 }, (_, i) => ({
    kind: 'playlist', source: 'BI', id: 'season77_' + (i + 1), name: '合集 ' + i, by: ''
  })),
  more: true
}

it.each([
  [26, true, true],
  [26, false, false],
  [undefined, true, true]
] as const)('哔哩哔哩合集续页无进展时保留原页，主动重试重新读取同一页，总数 %s，重复 %s', async (total, repeated, more) => {
  const list = { ...collections, total }
  const last = list.items.slice(0, 6).map((item, i) => ({ ...item, id: 'series77_' + (i + 1) }))
  const discover = vi.fn<Bridge['discover']>()
    .mockResolvedValueOnce({ items: repeated ? list.items : [], songs: [], more })
    .mockResolvedValueOnce({ items: last, songs: [], total: 26, more: false })
  const pages = new CataloguePaging({ lookup: vi.fn(), discover })
  await expect(pages.append(list, undefined, () => 98)).rejects.toThrow('unavailable')
  expect(list).toMatchObject({ page: 1, y: 43, more: true })
  expect(list.items).toHaveLength(20)
  expect(discover).toHaveBeenCalledOnce()
  const next = (await pages.append(list, undefined, () => 101))?.next
  expect(discover.mock.calls.map(call => call.slice(2, 5))).toEqual([[2, 'BI', false], [2, 'BI', true]])
  expect(next).toMatchObject({ page: 2, total: 26, more: false, y: 101 })
  expect(next?.items).toEqual([...list.items, ...last])
})

it('哔哩哔哩合集末页有新卡片但总数未齐，先展示再手动补同一页', async () => {
  const cards = Array.from({ length: 106 }, (_, i) => ({
    ...collections.items[0], id: 'season77_' + (i + 1)
  }))
  const list = { ...collections, page: 5, total: 106, items: cards.slice(0, 95) }
  const last = { items: cards.slice(100), total: 106, songs: [], more: false }
  const discover = vi.fn<Bridge['discover']>()
    .mockResolvedValueOnce(last)
    .mockResolvedValueOnce(last)
    .mockResolvedValueOnce({ ...last, items: cards.slice(95) })
  const pages = new CataloguePaging({ lookup: vi.fn(), discover })
  const partial = (await pages.append(list, undefined, () => 101))!.next!
  expect(partial).toMatchObject({ page: 6, total: 106, more: false, y: 101, failed: ['BI'], pending: { BI: [6] } })
  expect(partial.items).toEqual([...list.items, ...last.items])
  expect(list.items).toHaveLength(95)
  expect(discover).toHaveBeenCalledOnce()
  const repeat = await pages.retry(pages.begin(), partial, 'BI', () => 125)
  expect(repeat?.next).toMatchObject({ items: partial.items, failed: ['BI'], pending: { BI: [6] }, y: 125 })
  const completed = await pages.retry(pages.begin(), repeat!.next, 'BI', () => 142)
  expect(completed?.next).toMatchObject({ more: false, y: 142, total: 106, failed: [], pending: {} })
  expect(completed?.next.items).toEqual([...partial.items, ...cards.slice(95, 100)])
  expect(discover.mock.calls.map(call => call.slice(2, 5))).toEqual([[6, 'BI', false], [6, 'BI', true], [6, 'BI', true]])
})

it('合集两页部分重叠时记住交界处，末页补查原页也不会重启下一页', async () => {
  const cards = Array.from({ length: 46 }, (_, i) => ({ ...collections.items[0], id: 'season77_' + i }))
  const first = { ...collections, items: cards.slice(5, 25) }
  const middle = { items: cards.slice(20, 40), total: 46, songs: [], more: true }
  const discover = vi.fn<Bridge['discover']>()
    .mockResolvedValueOnce(middle)
    .mockResolvedValueOnce({ ...middle, items: cards.slice(40), more: false })
    .mockResolvedValueOnce({ ...middle, items: cards.slice(0, 20) })
  const pages = new CataloguePaging({ lookup: vi.fn(), discover })
  const second = (await pages.append(first, undefined, () => 23))!.next!
  expect(second.items).toHaveLength(35)
  const last = (await pages.append(second, undefined, () => 240))!.next!
  expect(last).toMatchObject({ page: 3, more: false, failed: ['BI'], pending: { BI: [1, 2] } })
  expect(last.items).toHaveLength(41)
  const recovered = (await pages.retry(pages.begin(), last, 'BI', () => 315))!.next
  expect(recovered).toMatchObject({ page: 3, more: false, y: 315, failed: [], pending: {} })
  expect(recovered.items).toEqual([...last.items, ...cards.slice(0, 5)])
  expect(discover.mock.calls.map(call => call.slice(2, 5))).toEqual([[2, 'BI', false], [3, 'BI', false], [1, 'BI', true]])
  expect(last.pending).toEqual({ BI: [1, 2] })
})

it('合集补读仍缺失时可以轮到交界的另一页，其他来源的缺口不丢失', () => {
  const list = { ...collections, page: 3, more: false, total: 23, failed: ['BI', 'NC'], pending: { BI: [1, 2], NC: [3] } }
  const repeat = { items: list.items, songs: [], more: true, total: 23 }
  const first = restoreCataloguePage(list, 'BI', 1, repeat, 113)
  expect(first).toMatchObject({ pending: { BI: [2, 1], NC: [3] }, more: false })
  const extra = list.items.slice(0, 3).map((x, i) => ({ ...x, id: 'series77_' + i }))
  const full = restoreCataloguePage(first, 'BI', 2, { ...repeat, items: extra }, 121)
  expect(full).toMatchObject({ pending: { NC: [3] }, failed: ['NC'], more: false })
  expect(full.items).toHaveLength(23)
})

it('哔哩哔哩合集补页更新总数并保留翻页资格，其他来源不按合集总数判断缺口', () => {
  const last = { ...collections, more: false, total: 26, failed: ['BI'], pending: { BI: [1] } }
  const response = { items: collections.items.slice(-3), songs: [], more: false }
  expect(restoreCataloguePage(last, 'BI', 1, { ...response, total: 20 }, 0))
    .toMatchObject({ failed: [], total: 20, more: false })
  expect(restoreCataloguePage(last, 'BI', 1, { ...response, total: 30, more: true }, 0))
    .toMatchObject({ failed: [], total: 30, more: true })
  expect(restoreCataloguePage({ ...last, kind: 'userSavedId' }, 'BI', 1, response, 0))
    .toMatchObject({ failed: [], pending: {} })
})

it('合集单页少卡片也可以按原页码补查，未知总数及其他目录不推测缺页', () => {
  const list = { ...collections, items: collections.items.slice(0, 3), total: 4, more: false }
  const first = reconcileCollectionDirectory(list)
  expect(first).toMatchObject({ pending: { BI: [1] }, failed: ['BI'], more: false })
  const data = { items: collections.items.slice(0, 4), songs: [], total: 4, more: false }
  const complete = restoreCataloguePage(first, 'BI', 1, data, 58)
  expect(complete).toMatchObject({ pending: {}, failed: [], items: data.items, more: false, y: 58 })
  const unknown = { ...list, total: undefined }
  const saved = { ...list, kind: 'userSavedId' }
  expect(reconcileCollectionDirectory(unknown)).toBe(unknown)
  expect(reconcileCollectionDirectory(saved)).toBe(saved)
})

it('空间首页只给出部分合集时保留重试，完整目录恢复后才显示到底', async () => {
  const preview = { partial: 'directoryPreview' as const }
  const cards = Array.from({ length: 24 }, (_, i) => ({ ...collections.items[0], id: 'season77_' + i }))
  const partial = { ...collections, items: [...cards.slice(0, 11), ...cards.slice(21)], bili: preview, more: false }
  const initial = reconcileCollectionDirectory(partial)
  expect(initial).toMatchObject({ pending: { BI: [1] }, failed: ['BI'], more: false, bili: preview })
  const discover = vi.fn<Bridge['discover']>()
    .mockResolvedValueOnce(partial)
    .mockResolvedValueOnce({ items: cards.slice(0, 20), songs: [], total: 24, more: true })
    .mockResolvedValueOnce({ items: cards.slice(20), songs: [], total: 24, more: false })
  const pages = new CataloguePaging({ lookup: vi.fn(), discover })
  const repeated = (await pages.retry(pages.begin(), initial, 'BI', () => 82))!.next
  expect(repeated).toMatchObject({ pending: { BI: [1] }, failed: ['BI'], items: partial.items, y: 82 })
  const first = (await pages.retry(pages.begin(), repeated, 'BI', () => 99))!.next
  expect(first).toMatchObject({ more: true, failed: [], total: 24, y: 99 })
  expect(first.bili?.partial).toBeUndefined()
  const last = (await pages.append(first, undefined, () => 126))!.next!
  expect(last).toMatchObject({ more: false, failed: [], total: 24, y: 126 })
  expect(last.bili?.partial).toBeUndefined()
  expect(last.items).toEqual([...partial.items, ...cards.slice(11, 21)])
  expect(discover.mock.calls.map(args => args.slice(2, 5))).toEqual([[1, 'BI', true], [1, 'BI', true], [2, 'BI', false]])
})

it('合集单源重试不能清除其他来源相同页码的待补记录', () => {
  const list = { ...collections, page: 3, total: 24, more: false, pending: { BI: [1, 2], NC: [1, 3] } }
  const result = restoreCataloguePage(list, 'BI', 1, { items: list.items, songs: [], more: true }, 97)
  expect(result.pending).toEqual({ BI: [2, 1], NC: [1, 3] })
  expect(list.pending).toEqual({ BI: [1, 2], NC: [1, 3] })
})

it('补查交界页凑齐全部合集后关闭下一页，最新页缩小总数后也不能沿用旧的翻页资格', () => {
  const list = { ...collections, page: 2, total: 21, pending: { BI: [1, 2] } }
  const item = { ...list.items[0], id: 'series77_21' }
  const full = restoreCataloguePage(list, 'BI', 1, { items: [item], songs: [], total: 100, more: true }, 90)
  expect(full).toMatchObject({ total: 21, more: false, pending: {}, failed: [], y: 90 })
  const smaller = restoreCataloguePage(list, 'BI', 2, { items: list.items, songs: [], total: 20, more: false }, 91)
  expect(smaller).toMatchObject({ total: 20, more: false, pending: {}, failed: [], y: 91 })
  expect(list.more).toBe(true)
})

it('合集续页手动刷新遭遇网络错误后，继续重试仍绕过已知的重复缓存', async () => {
  const discover = vi.fn<Bridge['discover']>()
    .mockResolvedValueOnce({ items: collections.items, songs: [], more: false })
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({ items: [], songs: [], total: 20, more: false })
  const pages = new CataloguePaging({ lookup: vi.fn(), discover })
  await expect(pages.append(collections, undefined, () => 43)).rejects.toThrow('unavailable')
  await expect(pages.append(collections, undefined, () => 43)).rejects.toThrow('offline')
  await pages.append(collections, undefined, () => 43)
  expect(discover.mock.calls.map(call => call[4])).toEqual([false, true, true])
})

it('哔哩哔哩合集整页后允许空末页，也接受平台更新后的总数', async () => {
  const discover = vi.fn<Bridge['discover']>()
    .mockResolvedValueOnce({ items: [], songs: [], more: false })
    .mockResolvedValueOnce({ items: [], songs: [], total: 20, more: false })
  const pages = new CataloguePaging({ lookup: vi.fn(), discover })
  for (const total of [undefined, 26]) {
    const next = await pages.append({ ...collections, total }, undefined, () => 10)
    expect(next?.next).toMatchObject({ page: 2, items: collections.items, more: false })
  }
})

it('切回合集后，迟到的重复页不能触发新访问强制刷新，其他列表的重复末页正常结束', async () => {
  const old = delayed()
  const repeat = { items: collections.items, songs: [], more: true }
  const discover = vi.fn<Bridge['discover']>().mockReturnValueOnce(old.promise).mockResolvedValue(repeat)
  const pages = new CataloguePaging({ lookup: vi.fn(), discover })
  const stale = pages.append(collections, undefined, () => 43)
  pages.begin()
  old.resolve({ ...response, ...repeat })
  expect(await stale).toBeUndefined()
  await expect(pages.append(collections, undefined, () => 43)).rejects.toThrow('unavailable')
  pages.begin()
  await expect(pages.append(collections, undefined, () => 43)).rejects.toThrow('unavailable')
  const saved = await pages.append({ ...collections, kind: 'userSavedId' }, undefined, () => 43)
  expect(saved?.next?.more).toBe(false)
  expect(discover.mock.calls.map(call => call[4])).toEqual([false, false, false, false])
})

it('区分编号空结果、失败来源和等待补页，保留筛选与双语错误', () => {
  const blank = { songs: [], items: [] }
  expect(emptyCatalogue(blank, 'artistId', '1', 'NC', true)).toBe(true)
  expect(emptyCatalogue(blank, 'artistId', '1', 'NC', false)).toBe(false)
  expect(emptyCatalogue({ ...blank, more: true }, 'albumId', '1', 'NC', true)).toBe(false)
  expect(emptyCatalogue(blank, result.kind, '甲', 'ALL', false, { ...response, failed: ['NC'] })).toBe(
    false
  )
  const tags = [{ id: '1', name: '甲' }]
  expect(kugouFilters(undefined, { kg: { tags, bookRanks: undefined } })?.tags).toEqual(tags)
  expect(lookupNotice((zh) => zh, { ...response, responded: 0, issues: { NC: 'timeout' } })).toBe(
    '请求超时'
  )
  expect(catalogueError((_, en) => en, 'restricted', { target: 'HK', kind: 'mv', term: '甲' })).toContain(
    'Haokan'
  )
})

it('预览离开后按访问标记补齐原页，切回原查询也不能写入新访问', () => {
  const entry = { ...result, loadingKey: 5, y: 73 }
  const incoming = { ...response, failed: ['KG'] }
  expect(finishPreview(entry, 5, incoming)).toMatchObject({ y: 73, settledKey: 5, pending: { KG: [2] } })
  expect(finishPreview(entry, 5, incoming, 0)).toMatchObject({ y: 0, incomplete: false })
  expect(finishPreview(entry, 5)).toMatchObject({ incomplete: true, songs: entry.songs })
  expect(finishPreview(entry, 4, incoming, 33)).toBe(entry)
  expect(catalogueError((_, en) => en, 'constructor')).toBe('Unavailable. Try again.')
})
