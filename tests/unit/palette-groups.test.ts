import { expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { parseQuery } from '../../src/renderer/src/features/commands/commandQuery'
import { extendedCommands } from '../../src/renderer/src/features/commands/extendedCommands'

function palette() {
  const s = empty()
  const send = vi.fn(), edit = vi.fn()
  const controls = {
    count: 0, selected: 0, filtered: false, playlist: 'A', filter: vi.fn(),
    selectAll: vi.fn(), invert: vi.fn(), clear: vi.fn(), play: vi.fn(), append: vi.fn(),
    insert: vi.fn(), like: vi.fn(), remove: vi.fn(), jot: vi.fn(), visible: vi.fn(), saveSort: vi.fn()
  }
  const ctx = {
    s, en: false, time: 0, total: 0, liked: false, send,
    set: vi.fn(), visit: vi.fn(), open: vi.fn(), playPage: vi.fn(), selection: () => controls
  }
  const commands = (text = '') => extendedCommands(ctx, parseQuery(text), edit)
  const command = (id: string) => commands().find((row) => row.id === id)!
  return { s, send, edit, controls, command, commands }
}

it('没有待播条目时禁用清空待播，已有队列视图时按视图判断并传递版本', () => {
  const { s, send, command } = palette()
  s.queue = [{ key: 'a', id: 'same' }]
  s.current = 'a'
  expect(command('clearUpcoming').disabled).toBeTruthy()
  s.queue.push({ key: 'b', id: 'same' })
  expect(command('clearUpcoming').disabled).toBeUndefined()
  s.queueView = { version: 7, pins: [], tail: [], played: ['b'], upcoming: [], failed: [], canRedo: false }
  expect(command('clearUpcoming').disabled).toBeTruthy()
  s.queueView.upcoming = ['b']
  command('clearUpcoming').run()
  expect(send).toHaveBeenCalledWith({ type: 'queueEdit', action: 'keep', version: 7 })
})

it('随机排序按出现位置处理同一歌曲，原队列由主进程负责更新', () => {
  const { s, send, command } = palette()
  s.queue = [{ key: 'a', id: 'same' }, { key: 'b', id: 'same' }]
  command('shuffleQueue').run()
  expect(send).toHaveBeenCalledWith({ type: 'reorder', ids: expect.arrayContaining(['a', 'b']) })
  expect(s.queue.map((row) => row.key)).toEqual(['a', 'b'])
})

it('空列表不可全选或反选，仍可编辑和提交筛选条件', () => {
  const { controls, edit, command, commands } = palette()
  expect(command('listAll').disabled).toBeTruthy()
  expect(command('listInvert').disabled).toBeTruthy()
  command('filter').run()
  expect(edit).toHaveBeenCalledWith('筛选 ')
  const filtered = commands('筛选 test')
  expect(filtered.map((row) => row.id)).toEqual(['filter'])
  filtered[0].run()
  expect(controls.filter).toHaveBeenCalledWith('test')
  controls.count = 2
  expect(command('listAll').disabled).toBeUndefined()
  expect(command('listInvert').disabled).toBeUndefined()
  command('listAll').run()
  expect(controls.selectAll).toHaveBeenCalledOnce()
})
