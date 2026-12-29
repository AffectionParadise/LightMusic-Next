import { expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import type { PaletteContext } from '../../src/renderer/src/features/commands/playerCommands'
import type { CommandAdder, CommandText } from '../../src/renderer/src/features/commands/commandGroups'
import { addQueueCommands } from '../../src/renderer/src/features/commands/queueCommands'
import { addListCommands } from '../../src/renderer/src/features/commands/listCommands'

type Added = { id: string; run: () => void; disabled?: string }

function register() {
  const actions: Added[] = []
  const add: CommandAdder = (id, _icon, _zh, _english, run, disabled) => {
    actions.push({ id, run, disabled })
  }
  return { actions, add }
}

function context(): PaletteContext {
  return {
    s: empty(),
    en: false,
    time: 0,
    total: 0,
    liked: false,
    send: vi.fn(),
    set: vi.fn(),
    visit: vi.fn(),
    open: vi.fn(),
    playPage: vi.fn()
  }
}

const tr: CommandText = zh => zh

it('队列命令组统一传递队列版本并保留批量编辑前缀', () => {
  const ctx = context()
  ctx.s.queue = [{ key: 'a', id: 'a' }, { key: 'b', id: 'b' }]
  ctx.s.queueView = { version: 4, pins: [], tail: [], played: [], upcoming: ['b'], failed: [], canRedo: true }
  const { actions, add } = register()
  const edit = vi.fn()
  addQueueCommands({ ctx, add, tr, edit, prefix: id => '@' + id, needQueue: undefined })

  actions.find(action => action.id === 'redoQueue')?.run()
  actions.find(action => action.id === 'queueNext')?.run()

  expect(ctx.send).toHaveBeenCalledWith({ type: 'queueEdit', action: 'redo', version: 4 })
  expect(edit).toHaveBeenCalledWith('@queue--next ')
})

it('列表命令组只通过选区控制器执行列表动作', () => {
  const ctx = context()
  const controls = {
    count: 2,
    selected: 0,
    filtered: false,
    playlist: '本地音乐',
    filter: vi.fn(),
    selectAll: vi.fn(),
    invert: vi.fn(),
    clear: vi.fn(),
    play: vi.fn(),
    append: vi.fn(),
    insert: vi.fn(),
    like: vi.fn(),
    remove: vi.fn(),
    jot: vi.fn(),
    visible: vi.fn(),
    saveSort: vi.fn()
  }
  const { actions, add } = register()
  const edit = vi.fn()
  addListCommands({ ctx, add, tr, edit, prefix: id => '@' + id, selection: controls })

  actions.find(action => action.id === 'localSearch')?.run()
  actions.find(action => action.id === 'listAll')?.run()
  actions.find(action => action.id === 'playVisible')?.run()

  expect(edit).toHaveBeenCalledWith('@localSearch')
  expect(controls.selectAll).toHaveBeenCalledOnce()
  expect(controls.visible).toHaveBeenCalledWith('play')
})
