import { useLayoutEffect, useRef, useState, type DragEvent, type RefObject } from 'react'
import type { QueueReview, QueueResults, Tab } from './useQueueResults'
import { queueCanMove, queueDropAfter, queueMove } from './queueSelection'
import type { QueueCommand } from '../../../../shared/queue'

type Placement = { key: string; after: boolean }
type Input = {
  list: RefObject<HTMLDivElement | null>
  tab: Tab
  review?: QueueReview
  filter: boolean
  query: string
  version?: number
  results: QueueResults
  commit: (command: QueueCommand, group: string[]) => void
}

const dragType = 'application/x-lightmusic-queue-entry'

export function useQueueReorder({ list, tab, review, filter, query, version, results, commit }: Input) {
  const { needle, keys, selected } = results
  const movable = queueCanMove(tab, !!review, filter && !!needle)
  const [drop, show] = useState<Placement>()
  const drag = useRef<{ group: string[]; token: string } | undefined>(undefined)

  function cancel() {
    if (!drag.current) return
    drag.current = undefined
    show(undefined)
  }

  useLayoutEffect(() => {
    cancel()
  }, [version, tab, review, filter, query])

  useLayoutEffect(() => {
    // 长列表滚动时原行可能已被回收，结束和取消不能只依赖行上的 dragend。
    window.addEventListener('dragend', cancel, true)
    window.addEventListener('drop', cancel)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('dragend', cancel, true)
      window.removeEventListener('drop', cancel)
      window.removeEventListener('blur', cancel)
    }
  }, [])

  function move(group: string[], key: string, after: boolean) {
    if (!movable) return false
    const change = queueMove(results, tab, group, key, after)
    if (!change) return false
    commit(change.command, change.moved)
    return true
  }

  function nudge(direction: -1 | 1) {
    if (!movable || !selected.length) return
    const edge = keys.indexOf(direction < 0 ? selected[0] : selected[selected.length - 1])
    const target = edge + direction
    if (edge >= 0 && keys[target] && move(selected, keys[target], direction > 0)) return target
  }

  function row(key: string, title: string, picked: boolean) {
    return {
      draggable: movable,
      'data-placement': drop?.key === key ? (drop.after ? 'after' : 'before') : undefined,
      onDragStart(e: DragEvent<HTMLDivElement>) {
        cancel()
        if (!movable) return
        const token = crypto.randomUUID()
        drag.current = { group: picked ? selected : [key], token }
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', title)
        e.dataTransfer.setData(dragType, token)
      },
      onDragOver(e: DragEvent<HTMLDivElement>) {
        if (!movable || !drag.current || !e.dataTransfer.types.includes(dragType)) return
        e.preventDefault()
        const after = queueDropAfter(e.clientY, e.currentTarget.getBoundingClientRect())
        if (drop?.key !== key || drop.after !== after) show({ key, after })
        const el = list.current
        if (!el) return
        const box = el.getBoundingClientRect()
        if (e.clientY < box.top + 28 || e.clientY > box.bottom - 28)
          el.scrollBy(0, e.clientY < box.top + 28 ? -14 : 14)
      },
      onDrop(e: DragEvent<HTMLDivElement>) {
        const active = drag.current
        cancel()
        if (!active || e.dataTransfer.getData(dragType) !== active.token) return
        e.preventDefault()
        e.stopPropagation()
        // 拖动末帧可能还没提交指示线，放下时以实际行和指针位置为准。
        move(active.group, key, queueDropAfter(e.clientY, e.currentTarget.getBoundingClientRect()))
      }
    }
  }
  return { row, nudge, count: drop ? drag.current?.group.length : undefined }
}
