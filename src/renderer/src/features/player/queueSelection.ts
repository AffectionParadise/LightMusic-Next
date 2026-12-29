import { selectRows } from '../../../../core/queueView'
import type { QueueCommand } from '../../../../shared/queue'
import type { QueueResults, Tab } from './useQueueResults'

type Selection = Pick<QueueResults, 'keys' | 'picked' | 'selected'> & {
  byKey: Pick<QueueResults['byKey'], 'has'>
}

// 在视图内全选、反选或扩展选区时保留被筛掉的条目，已经离开队列的键不能重新带回。
export function replaceVisibleSelection(view: Selection, chosen: string[], next: string[]) {
  if (view.picked.size === view.selected.length) return next
  const visible = new Set(view.keys)
  return chosen.filter((k) => view.byKey.has(k) && !visible.has(k)).concat(next)
}

export function pickQueueRow(
  view: Selection,
  chosen: string[],
  key: string,
  anchor: string,
  shift: boolean,
  toggle: boolean,
  cursor?: string
) {
  const { keys, selected } = view
  if (!key || !keys.includes(key)) return
  // 锚点可能被删除或过滤。键盘从原光标开始，首次 Shift 点击则建立新的锚点。
  let from = key
  if (shift && keys.includes(anchor)) from = anchor
  else if (shift && cursor && keys.includes(cursor)) from = cursor
  const next = selectRows(keys, key, from, selected, shift, toggle)
  return { anchor: from, chosen: shift || toggle ? replaceVisibleSelection(view, chosen, next) : next }
}

export function queueHasOther(group: string[], current: string) {
  return group.some((key) => key !== current)
}

export function queueCanMove(tab: Tab, reviewing: boolean, filtered: boolean) {
  return tab !== 'played' && !reviewing && !filtered
}

// 拖动和键盘都按当前视图中的位置键排序。已切走的目标或选区不能产生部分移动。
export function queueMove(
  view: Pick<QueueResults, 'keys' | 'pins'>,
  tab: Tab,
  group: string[],
  target: string,
  after: boolean
): { moved: string[]; command: QueueCommand } | undefined {
  if (tab === 'played' || !target || !group.length || group.includes(target)) return
  const { keys, pins } = view
  const moving = new Set(group)
  const moved = keys.filter((k) => moving.has(k))
  if (moved.length !== group.length || !keys.includes(target)) return
  if (tab === 'all') {
    return {
      moved,
      command: { type: 'queueEdit', action: after ? 'after' : 'before', keys: moved, anchor: target }
    }
  }

  const rest = keys.filter((k) => !moving.has(k))
  const pos = rest.indexOf(target) + Number(after)
  if (pos === keys.indexOf(moved[0]) && moved.every((k, i) => keys[pos + i] === k)) return
  // “接下来”只是播放计划。保留移动位置之前的顺序以及之后已经点播的条目。
  const priority = rest.slice(0, pos).concat(moved, rest.slice(pos).filter((k) => pins.has(k)))
  return { moved, command: { type: 'queueEdit', action: 'next', keys: priority } }
}

export function queueDropAfter(y: number, box: Pick<DOMRect, 'top' | 'height'>) {
  return y >= box.top + box.height / 2
}
