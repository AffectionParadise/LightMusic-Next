import { useMemo } from 'react'
import type { HistoryFilter } from '../../../../core/historyView'
import { HistorySelection } from '../../../../core/historySelection'
import { historyBatchLimit, type HistoryEvent as Row } from '../../../../shared/playHistory'
import type { Shared } from '../../lib/appContract'

export type Menu = {
  anchor: HTMLElement | { x: number; y: number; origin?: HTMLElement }
  row?: Row
  group?: Row[]
  manage?: boolean
  fromCount?: boolean
  selection?: boolean
}

export const rowKey = (row: Row, view: HistoryFilter['view']) => view === 'timeline' ? row.key : row.id

type Actions = Pick<Shared, 's' | 'en' | 'send'> & {
  f: HistoryFilter
  rows: Row[]
  busy: boolean
  picked: HistorySelection
  pick: (next: HistorySelection) => void
  available: (row: Row) => boolean
  lookup: (term: string) => void
  playingPage: () => void
}

// 单曲、批量播放与删除共用当前筛选结果，时间轴保留同一曲目的多次出现。
export function useHistoryActions({
  s, en, send, f, rows, busy, picked, pick, available, lookup, playingPage
}: Actions) {
  const selected = useMemo(
    () => (picked.size ? rows.filter((e) => picked.has(rowKey(e, f.view))) : []),
    [rows, picked, f.view]
  )
  const chosen = selected.length ? selected : rows
  const playable = useMemo(() => chosen.some(available), [chosen, available])
  const overLimit = chosen.length > historyBatchLimit
  function playChosen() {
    if (busy || overLimit) return
    const ready = chosen.filter(available)
    replay(ready, f.view === 'resume' ? ready[0]?.position : 0)
  }
  const checkAll = () => {
    if (!busy)
      pick(
        selected.length === rows.length
          ? HistorySelection.of()
          : HistorySelection.of(rows.map((e) => rowKey(e, f.view)))
      )
  }
  const invert = () => {
    if (busy) return
    pick(HistorySelection.of(rows.map((e) => rowKey(e, f.view)).filter((key) => !picked.has(key))))
  }
  function replay(items: Row[], position = 0, index = 0) {
    if (busy || !items.length || items.length > historyBatchLimit) return
    const item = items[index]
    if (!item) return
    if (
      item.end === 'active' &&
      position > 0 &&
      s.tools &&
      s.queue.find((x) => x.key === s.current)?.id === item.id
    ) {
      if (!s.playing) send({ type: 'toggle' })
    } else
      send({ type: 'play', ids: items.map((e) => e.id), index, position, origin: en ? 'History' : '播放历史' })
    if (item.video) playingPage()
  }
  function play(row: Row) {
    // 查找和超量时的单曲播放不会经过筛选列表的索引校验。
    if (busy || !rows.includes(row)) return
    if (!available(row)) return lookup(row.title + ' ' + row.artist)
    if (rows.length > historyBatchLimit) return replay([row], f.view === 'resume' ? row.position : 0)
    const items = rows.filter(available)
    replay(items, f.view === 'resume' ? row.position : 0, items.indexOf(row))
  }
  function remove() {
    if (busy || overLimit || !selected.length) return
    send({
      type: 'history',
      action: f.view === 'timeline' ? 'delete' : f.view === 'resume' ? 'dismiss' : 'hide',
      keys: selected.map((row) => rowKey(row, f.view))
    })
  }
  return { selected, chosen, playable, overLimit, playChosen, checkAll, invert, replay, play, remove }
}
