import { expect, it, vi } from 'vitest'
import {
  CataloguePaging,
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
