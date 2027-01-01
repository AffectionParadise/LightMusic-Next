import { beforeEach, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { empty, type Entity, type Local } from '../../src/shared/model'
import { connectSearch } from '../../src/main/ipc/search'
import { noteSearchPrivacy } from '../../src/core/browseMemory'

const ipc = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  const register = (name: string, handler: (...args: unknown[]) => unknown) => handlers.set(name, handler)
  return { handlers, register, lookup: vi.fn(), search: vi.fn() }
})
vi.mock('electron', () => ({ ipcMain: { handle: ipc.register, on: ipc.register } }))
vi.mock('../../src/main/library/library', () => ({ publicInfo: (track: Local) => track }))
vi.mock('../../src/services/online', () => ({ search: ipc.search }))
vi.mock('../../src/services/search/lookup', () => ({
  lookupSchema: { parse: (input: unknown) => input },
  lookup: ipc.lookup
}))

const request = { kind: 'music', term: '示例', source: 'NC', page: 1 }
const track = { id: 'one', title: '测试', artist: '', album: '', duration: 2, format: 'wav' }
const page = { songs: [track], items: [], failed: [], responded: 1 }
const event = { sender: { isDestroyed: () => false, send: vi.fn() } }

it('综合检索的预览和终态携带相同策略，修改设置不污染补页', async () => {
  const {state} = fixture()
  state.prefs.searchExcludedSources = 'NC'
  state.prefs.searchAssistance = 'off'
  ipc.lookup.mockImplementationOnce(async (_req, _signal, _publish, preview) => {
    preview(page)
    return page
  }).mockResolvedValueOnce(page)
  const query = {...request, source:'ALL'}
  const response = await ipc.handlers.get('lookup')!(event, 1, query, true) as { querySnapshot: number }
  expect(response.querySnapshot).toBeGreaterThan(0)
  expect(event.sender.send).toHaveBeenCalledWith('lookup-ready', {id:1, page:response})
  state.prefs.searchExcludedSources = 'QQ'
  state.prefs.searchAssistance = 'pinyin'
  await ipc.handlers.get('lookup')!(event, 2, {...query, page:2, querySnapshot:response.querySnapshot}, false)
  expect(ipc.lookup.mock.calls[1][5]).toMatchObject({excluded:'NC', fuzzy:false, pinyin:false})
})

it.each(['music', 'mv', 'playlist'])('%s 私密搜索跳过首屏写入，慢请求不恢复旧词次序', async kind => {
  const {state} = fixture()
  state.prefs.pauseSearchHistoryInPrivate = true
  state.prefs.privateBrowsing = false
  state.prefs.rememberSources = true
  const history = ['较新', request.term]
  if (kind === 'music') state.searches = history
  else state.catalogSearches[kind] = history
  const lookup = () => ipc.handlers.get('lookup')!(event, 1, {...request, kind})
  ipc.lookup.mockResolvedValueOnce(page).mockResolvedValueOnce(page).mockResolvedValueOnce(page)
  const first = lookup()
  state.privateSession = true
  noteSearchPrivacy(state)
  state.privateSession = false
  await first
  expect(kind === 'music' ? state.searches : state.catalogSearches[kind]).toBe(history)
  state.prefs.historyPrivate = true
  const next = lookup()
  state.prefs.historyPrivate = false
  await next
  expect(kind === 'music' ? state.searches : state.catalogSearches[kind]).toBe(history)
  expect(state.sourceMemory[kind]).toBe('NC')
  await lookup()
  expect(kind === 'music' ? state.searches : state.catalogSearches[kind]).toEqual([request.term, '较新'])
})

beforeEach(() => {
  vi.clearAllMocks()
  ipc.handlers.clear()
})

function fixture() {
  const state = empty()
  const effects = { putSongs: vi.fn(), catalogueCard: vi.fn((item: Entity) => item), refresh: vi.fn() }
  let owner: BrowserWindow | undefined = {} as BrowserWindow
  const close = connectSearch(() => owner, state, effects)
  const lookup = () => ipc.handlers.get('lookup')!(event, 1, request, true)
  return { state, effects, close, lookup, detach: () => { owner = undefined } }
}

it.each(['窗口失效', '请求取消', '程序退出'])('%s后迟到的预览、歌曲和目录项不再发布', async reason => {
  const { lookup, state, effects, detach, close } = fixture()
  ipc.lookup.mockImplementationOnce(async (_req, _signal, publish, preview) => {
    await Promise.resolve()
    publish.songs([track])
    publish.item({ id: 'item' })
    preview(page)
    return page
  })
  const response = lookup()
  if (reason === '窗口失效') detach()
  else if (reason === '请求取消') ipc.handlers.get('cancel-lookup')!(event, 1)
  else close()
  await expect(response).rejects.toThrow()
  expect(effects.putSongs).not.toHaveBeenCalled()
  expect(effects.catalogueCard).not.toHaveBeenCalled()
  expect(effects.refresh).not.toHaveBeenCalled()
  expect(event.sender.send).not.toHaveBeenCalled()
  expect(state.searches).toEqual([])
})

it('活动窗口的预览和最终结果都能发布，两个入口共用首屏搜索历史', async () => {
  const { state, effects, lookup } = fixture()
  ipc.lookup.mockImplementationOnce(async (_req, _signal, publish, preview) => {
    publish.songs([track])
    publish.item({ id: 'item' })
    preview(page)
    return page
  })
  await expect(lookup()).resolves.toBe(page)
  expect(event.sender.send).toHaveBeenCalledWith('lookup-ready', { id: 1, page })
  expect(effects.catalogueCard).toHaveBeenCalledOnce()
  ipc.search.mockResolvedValueOnce([track])
  await ipc.handlers.get('search')!(event, request.term, 'NC', 1)
  expect(effects.putSongs).toHaveBeenCalledTimes(2)
  expect(state.searches).toEqual([request.term])
})

it('非主窗口不能搜索，尚未返回的旧搜索不能写入主窗口', async () => {
  const { effects, detach, lookup } = fixture()
  ipc.search.mockResolvedValueOnce([track])
  const first = ipc.handlers.get('search')!(event, '旧值', 'NC', 1)
  detach()
  await expect(lookup()).rejects.toThrow('window')
  await expect(first).resolves.toEqual([])
  expect(effects.putSongs).not.toHaveBeenCalled()
  expect(effects.refresh).not.toHaveBeenCalled()
  expect(ipc.lookup).not.toHaveBeenCalled()
})
