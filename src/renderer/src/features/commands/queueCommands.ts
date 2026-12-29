import type { CommandAdder, CommandText } from './commandGroups'
import type { PaletteContext } from './playerCommands'
import { askUser } from '../../ui/DecisionDialog'

type QueueOptions = {
  ctx: PaletteContext
  add: CommandAdder
  tr: CommandText
  edit: (query: string) => void
  prefix: (id: 'queue') => string
  needQueue?: string
}

// 队列命令统一使用队列视图版本，避免菜单和快捷入口各自判断待播范围。
export function addQueueCommands({ ctx, add, tr, edit, prefix, needQueue }: QueueOptions) {
  const { s, send } = ctx
  const two = s.queue.length < 2 ? tr('队列至少需要两项', 'Needs two tracks') : undefined
  add(
    'shuffleQueue', 'queueShuffle', '打乱队列顺序', 'Shuffle queue order', () => {
      const ids = s.queue.map(entry => entry.key)
      for (let i = ids.length - 1; i > 0; --i) {
        const j = Math.floor(Math.random() * (i + 1))
        const value = ids[i]
        ids[i] = ids[j]
        ids[j] = value
      }
      send({ type: 'reorder', ids })
    }, two
  )
  add('reverse', 'reverse', '倒序排列队列', 'Reverse queue', () => send({ type: 'reverse' }), two)
  add(
    'dedupe', 'deduplicate', '队列去重', 'Remove queue duplicates',
    () => send({ type: 'queueEdit', action: 'dedupe', version: s.queueView?.version }),
    new Set(s.queue.map(entry => entry.id)).size === s.queue.length ? tr('当前不可用', 'Unavailable') : undefined
  )
  add('undo', 'undoOrder', '撤销队列更改', 'Undo queue edit', () => send({ type: 'undo' }), s.canUndo ? undefined : tr('当前不可用', 'Unavailable'))
  add('redoQueue', 'redoOrder', '重做队列修改', 'Redo queue edit', () => send({ type: 'queueEdit', action: 'redo', version: s.queueView?.version }), s.queueView?.canRedo ? undefined : tr('当前不可用', 'Unavailable'))
  add('clearUpcoming', 'keepCurrent', '清空待播，保留当前', 'Clear upcoming', () => send({ type: 'queueEdit', action: 'keep', version: s.queueView?.version }), needQueue)
  add('clearQueue', 'queueClear', '清空播放队列', 'Clear queue', async () => {
    const ok = await askUser({
      kind: 'remove',
      title: tr('清空播放队列？', 'Clear the queue?'),
      description: tr('将停止播放并移出 ' + s.queue.length + ' 项，保留本地文件。撤销后暂停。', 'Stop and remove ' + s.queue.length + ' entries. Files are kept. Undo restores paused playback.'),
      confirm: tr('清空', 'Clear')
    })
    if (ok === 'confirm') send({ type: 'queueEdit', action: 'clear', version: s.queueView?.version })
  }, needQueue)
  for (const [id, icon, zh, english, flag] of [
    ['queueNext', 'queueMoveNext', '队列批量优先播放', 'Play matches next', 'next'],
    ['queueEnd', 'queueMoveEnd', '队列批量移至末尾', 'Move matches to the end', 'end'],
    ['queueRemove', 'queueRemove', '从队列批量移除', 'Remove queue matches', 'remove']
  ] as const) {
    add(id, icon, zh, english, () => edit(prefix('queue') + '--' + flag + ' '), needQueue, '--' + flag, undefined, true)
  }
}
