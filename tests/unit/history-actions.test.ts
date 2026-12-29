import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { canReportRow, defaultHistory, scopeOf, type HistoryFilter } from '../../src/core/historyView'
import { HistorySelection } from '../../src/core/historySelection'
import { empty } from '../../src/shared/model'
import { historyBatchLimit, type HistoryEvent } from '../../src/shared/playHistory'
import { useHistoryActions } from '../../src/renderer/src/features/history/useHistoryActions'

function actions(view: HistoryFilter['view'], keys: string[], busy = false, available = true) {
  const send = vi.fn(), lookup = vi.fn(), pick = vi.fn()
  const rows = ['first', 'second'].map((key) => ({ key, id: 'track' }) as HistoryEvent)
  let result!: ReturnType<typeof useHistoryActions>
  function Probe() {
    result = useHistoryActions({
      s: empty(), en: false, send, f: { ...defaultHistory(), view }, rows, busy,
      picked: HistorySelection.of(keys), pick, available: () => available,
      lookup, playingPage: vi.fn()
    })
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  return { ...result, send, rows, lookup, pick }
}

it('时间轴保留同曲的出现位置，播放和删除都命中第二次记录', () => {
  const item = actions('timeline', ['second'])
  item.play(item.rows[1])
  expect(item.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'play', index: 1 }))
  item.remove()
  expect(item.send).toHaveBeenCalledWith({ type: 'history', action: 'delete', keys: ['second'] })
})

it('旧行已不在结果或选择已失效时不发送无效命令', () => {
  const item = actions('timeline', ['old'])
  item.play({ ...item.rows[0], key: 'other' })
  item.remove()
  expect(item.send).not.toHaveBeenCalled()
})

it('超批量上限降级为单曲播放时仍核对行归属', () => {
  const item = actions('timeline', [])
  item.rows.length = historyBatchLimit + 1
  item.play({ ...item.rows[0], key: 'stale' })
  expect(item.send).not.toHaveBeenCalled()
  item.play(item.rows[1])
  expect(item.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'play', ids: ['track'], index: 0 }))
})

it('更新历史时保留旧行，禁用反选和不可播放项的查找入口', () => {
  const item = actions('timeline', ['second'], true, false)
  item.invert()
  item.play(item.rows[0])
  expect(item.pick).not.toHaveBeenCalled()
  expect(item.lookup).not.toHaveBeenCalled()
  const ready = actions('timeline', [], false, false)
  ready.play({ ...ready.rows[0], key: 'stale' })
  expect(ready.lookup).not.toHaveBeenCalled()
  ready.play(ready.rows[0])
  expect(ready.lookup).toHaveBeenCalledTimes(1)
})

it('报告按钮与提交范围共同排除无起点、空时长和未计入的时段', () => {
  const base = { key: 'a', started: 1, slots: { 4: 0, 5: 1000 } } as unknown as HistoryEvent
  const rows = [
    { ...base, key: 'no-start', started: 0 },
    { ...base, key: 'empty', includedSlots: [4] },
    { ...base, key: 'excluded', includedSlots: [] },
    { ...base, includedSlots: [5] }
  ]
  expect(rows.filter(canReportRow).map((row) => row.key)).toEqual(['a'])
  expect(scopeOf(rows)).toEqual({ keys: ['a'], slots: [5] })
})
