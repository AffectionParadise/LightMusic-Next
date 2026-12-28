import { beforeEach, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { empty, type Local } from '../../src/shared/model'
import type { Library } from '../../src/main/library/library'
import type { CatalogueQueries } from '../../src/main/library/catalogueQueries'
import type { CatalogueView } from '../../src/main/library/catalogueView'
import { connectCatalogue } from '../../src/main/ipc/catalogue'

const ipc = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  const register = (key: string, fn: (...args: unknown[]) => unknown) => handlers.set(key, fn)
  return { handlers, register }
})
vi.mock('electron', () => ({ ipcMain: { on: ipc.register, handle: ipc.register } }))
vi.mock('../../src/main/library/library', () => ({ publicInfo: (track: Local) => track }))
vi.mock('../../src/services/catalogue/discover', () => ({ kinds: ['playlist', 'rankId'] }))

beforeEach(() => {
  ipc.handlers.clear()
})

function setup() {
  const state = empty()
  state.prefs.rememberSources = true
  state.catalogSearches.playlist = ['旧词', '测试']
  const result = { items: [], songs: [], more: false }
  const browse = vi.fn(async () => result)
  const effects = { putSongs: vi.fn(), refresh: vi.fn(), isMini: () => false }
  let owner: BrowserWindow | undefined = {} as BrowserWindow
  const stop = connectCatalogue(
    () => owner,
    { s: state } as Library,
    { browse } as unknown as CatalogueQueries,
    { entities: new Map(), galleryPages: vi.fn(), catalogueCard: vi.fn() } as unknown as CatalogueView,
    effects
  )
  const discover = (page = 1, retry = false) =>
    ipc.handlers.get('discover')!({}, 'playlist', '测试', page, 'NC', retry)
  return {
    effects,
    state,
    browse,
    stop,
    discover,
    replace: () => {
      owner = {} as BrowserWindow
    }
  }
}

it.each(['窗口重建', '退出'])('%s时不接受旧目录请求回写搜索历史和曲库', async (cause) => {
  const { effects, state, stop, discover, replace } = setup()
  const pending = discover()
  if (cause === '退出') stop()
  else replace()
  await expect(pending).rejects.toThrow()
  expect(effects.putSongs).not.toHaveBeenCalled()
  expect(effects.refresh).not.toHaveBeenCalled()
  expect(state.catalogSearches.playlist).toEqual(['旧词', '测试'])
  expect(state.sourceMemory.playlist).toBeUndefined()
})

it('目录搜索只在首次请求成功后去重、截断并记住来源', async () => {
  const { state, discover } = setup()
  state.prefs.searchLimit = 1
  await discover(2)
  await discover(1, true)
  expect(state.catalogSearches.playlist).toEqual(['旧词', '测试'])
  await discover()
  expect(state.catalogSearches.playlist).toEqual(['测试'])
  expect(state.sourceMemory.playlist).toBe('NC')
})
