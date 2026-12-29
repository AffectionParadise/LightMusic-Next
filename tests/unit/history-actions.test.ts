import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { defaultHistory, type HistoryFilter } from '../../src/core/historyView'
import { HistorySelection } from '../../src/core/historySelection'
import { empty } from '../../src/shared/model'
import type { HistoryEvent } from '../../src/shared/playHistory'
import { useHistoryActions } from '../../src/renderer/src/features/history/useHistoryActions'

function actions(view: HistoryFilter['view'], keys: string[]) {
  const send = vi.fn()
  const rows = ['first', 'second'].map((key) => ({ key, id: 'track' }) as HistoryEvent)
  let result!: ReturnType<typeof useHistoryActions>
  function Probe() {
    result = useHistoryActions({
      s: empty(), en: false, send, f: { ...defaultHistory(), view }, rows, busy: false,
      picked: HistorySelection.of(keys), pick: vi.fn(), available: () => true,
      lookup: vi.fn(), playingPage: vi.fn()
    })
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  return { ...result, send, rows }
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
