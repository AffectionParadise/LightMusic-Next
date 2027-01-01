import { afterEach, expect, it, vi } from 'vitest'
import { commandIds } from '../../src/shared/commandKeys'
import { searchOptions, validSearchOption } from '../../src/shared/searchOptions'
import { CommandHistory } from '../../src/renderer/src/features/commands/useCommandUsage'
import { SearchPolicy } from '../../src/main/ipc/searchPolicy'
import { empty } from '../../src/shared/model'
import { discovery } from '../../src/core/discovery'
import { readMemory } from '../../src/core/browseMemory'

afterEach(() => vi.unstubAllGlobals())

it('本地相似推荐保留候选资格，忽略记录不读取历史，减少重复仅影响排序', () => {
  const seed = {id:'seed', title:'歌曲', artist:'同歌手', album:'唱片', format:'wav', duration:120}
  const recent = {...seed, id:'record', title:'甲'}
  const untouched = {...seed, id:'fresh', title:'乙', album:'其他'}
  const another = {...seed, id:'alt'}
  const rows = [recent, untouched, another, {...untouched, id:'missing', missing:true}]
  const list = (history: string[], mode?: 'ignore' | 'standard' | 'less') =>
    discovery(seed, rows, history, false, mode).map(result => result.track.id)
  expect(list(['record'])).toEqual(['alt', 'record', 'fresh'])
  expect(list(['record'], 'less')).toEqual(['alt', 'fresh', 'record'])
  expect(list([...Array<string>(30).fill('x'), 'record'], 'less')).toEqual(list([]))
  expect(list(new Proxy([], { get: () => { throw Error('private') } }), 'ignore')).toEqual(list([]))
})

it('缩短记忆预览需核对同批记录，未确认、取消和写入失败不删除，确认后立即保存', async () => {
  const storage = new Map<string, string>()
  const key = 'lightmusic.browse.v1'
  const now = Date.now()
  const old = {kind:'scroll', key:'local.old', at:now - 30 * 86400000, value:'32'}
  const recent = {...old, key:'local.young', at:now - 2 * 86400000}
  storage.set(key, JSON.stringify([old, recent]))
  expect(readMemory(storage.get(key)!, now, 30).size).toBe(1)
  const setItem = vi.fn((id: string, value: string) => storage.set(id, value))
  vi.stubGlobal('localStorage', {getItem:(id:string) => storage.get(id), setItem, removeItem: (id:string) => storage.delete(id)})
  vi.stubGlobal('window', {addEventListener: vi.fn()})
  vi.stubGlobal('document', {addEventListener: vi.fn()})
  const s = empty()
  s.prefs.rememberScroll = true
  s.prefs.browseRetentionDays = 7
  const memory = await import('../../src/renderer/src/ui/browseMemory')
  memory.configureMemory(s)
  expect(memory.effectiveRetention()).toBe(90)
  expect(memory.previewRetention(7).count).toBe(1)
  expect(JSON.parse(storage.get(key)!)).toEqual([old, recent])
  const plan = memory.previewRetention(7)
  setItem.mockImplementationOnce((id, value) => storage.set(id, value)).mockImplementationOnce(() => { throw Error('quota') })
  expect(plan.confirm()).toBe(false)
  expect(memory.effectiveRetention()).toBe(90)
  expect(memory.recall('scroll','local.old')).toBe('32')
  expect(JSON.parse(storage.get(key)!)).toEqual([old, recent])
  const next = memory.previewRetention(7)
  expect(next.current()).toBe(true)
  expect(next.confirm()).toBe(true)
  expect(memory.recall('scroll','local.old')).toBeUndefined()
  expect(memory.effectiveRetention()).toBe(7)
  expect(JSON.parse(storage.get(key)!)).toEqual([recent])
  expect(plan.confirm()).toBe(false)
  s.prefs.browseRetentionDays = 30
  memory.configureMemory(s)
  expect(memory.effectiveRetention()).toBe(30)
})

it('仅接受本域合法值，来源不能重复或指定未安装的目标', () => {
  for (const [key, value] of Object.entries(searchOptions)) {
    expect(validSearchOption(key, value)).toBe(true)
    expect(validSearchOption(key, null)).toBe(false)
  }
  expect(validSearchOption('other', null)).toBe(true)
  for (const value of ['NC,NC', 'foo', 'NC,', ' NC', 'ALL', 'https://example.org'])
    expect(validSearchOption('searchExcludedSources', value)).toBe(false)
  expect(validSearchOption('searchExcludedSources', 'NC,QQ')).toBe(true)
  expect(validSearchOption('suggestionDelayMs', '200')).toBe(false)
  expect(validSearchOption('browseRetentionDays', 0)).toBe(false)
})

it('同词重搜独立冻结综合来源与排序选项，跨页和失败重试拒绝串用', () => {
  const sessions = new SearchPolicy()
  const p = empty().prefs
  const request = {source: 'ALL', kind: 'music', term: '歌曲', page: 1}
  p.searchExcludedSources = 'NC'
  const first = sessions.lookup(request, p)
  p.searchExcludedSources = 'QQ'
  p.searchAssistance = 'off'
  const next = sessions.lookup(request, p)
  expect(next).toMatchObject({ excluded: 'QQ', assistance: 'off' })
  const more = {...request, page: 2, querySnapshot: first.querySnapshot}
  expect(sessions.lookup(more, p)).toBe(first)
  expect(sessions.lookup({...more, source: 'QQ', retry: true}, p)).toBe(first)
  expect(() => sessions.lookup({...more, source: 'NC', retry: true}, p)).toThrow('source')
  expect(() => sessions.lookup({...more, term: '换词'}, p)).toThrow('search-expired')
  expect(() => new SearchPolicy().lookup(more, p)).toThrow('search-expired')
  const legacy = sessions.lookup(request, p, true)
  p.searchExcludedSources = ''
  expect(sessions.lookup({...request, page: 2}, p, true)).toBe(legacy)
})

it('仅本次使用记录从不经置顶写盘，切换模式及清理不改变置顶', () => {
  const data = new Map<string, string>()
  const setItem = vi.fn((key: string, value: string) => data.set(key, value))
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key), setItem })
  const history = new CommandHistory()
  const [one, two, pin] = commandIds
  history.record('session', two)
  history.record('remember', 'unknown-argument')
  history.record('pinned', one)
  expect(setItem).not.toHaveBeenCalled()
  history.record('remember', one)
  history.togglePin(pin)
  expect(history.view('session')).toEqual({pinned:[pin], recent:[two], frequency:{[two]:1}})
  expect(new CommandHistory().view('remember')).toEqual({pinned:[pin], recent:[one], frequency:{[one]:1}})
  expect(new CommandHistory().view('session').recent).toEqual([])
  expect(history.view('pinned').recent).toEqual([])
  expect(history.clear()).toBe(true)
  expect(history.view('session').recent).toEqual([])
  expect(new CommandHistory().view('remember')).toEqual({pinned:[pin], recent:[], frequency:{}})
  setItem.mockImplementationOnce(() => { throw Error('quota') })
  expect(history.clear()).toBe(false)
})
