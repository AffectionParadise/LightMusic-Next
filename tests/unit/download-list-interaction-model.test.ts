import { describe, expect, it } from 'vitest'
import type { Job } from '../../src/shared/model'
import { downloadBatches } from '../../src/renderer/src/features/library/downloadListModel'
import {
  downloadDestination, invertDownloads, selectDownloadGroup, toggleAllDownloads, validDownloadFocus
} from '../../src/renderer/src/features/library/downloadListInteractionModel'

const job = (id: string): Job => ({ id, title: id, kind: 'music', state: '等待中', bytes: 0, total: 0 })

describe('下载列表选择模型', () => {
  it('在空选择和全选之间切换，并保留原顺序', () => {
    const jobs = [job('a'), job('b')]
    expect([...toggleAllDownloads(jobs, new Set())!]).toEqual(['a', 'b'])
    expect(toggleAllDownloads(jobs, new Set(['a', 'b']))).toEqual(new Set())
    expect(toggleAllDownloads([], new Set())).toEqual(new Set())
  })

  it('反选只返回未选任务，超过上限时保留原选择', () => {
    const jobs = [job('a'), job('b'), job('c')]
    expect([...invertDownloads(jobs, new Set(['b']))!]).toEqual(['a', 'c'])
    expect(invertDownloads(jobs, new Set(), 2)).toBeUndefined()
  })

  it('分组选择使用同一上限并拒绝过大的批次', () => {
    expect([...selectDownloadGroup([job('a'), job('b')])!]).toEqual(['a', 'b'])
    expect(selectDownloadGroup([job('a'), job('b')], 1)).toBeUndefined()
  })
})

describe('下载虚拟列表键盘定位', () => {
  const batch = ['b', 'c'].map(id => ({ ...job(id), batchId: 'pair' }))
  const view = downloadBatches([job('a'), ...batch, job('d'), job('e')], new Set(['pair']), false)

  it('连续按键仅沿用同一可见任务的待定位索引，排序后以实际焦点为准', () => {
    expect(downloadDestination(view, 'ArrowDown', 0, { index: 2, id: 'd' })).toEqual({ from: 2, to: 3 })
    expect(downloadDestination(view, 'ArrowDown', 0, { index: 2, id: 'e' })).toEqual({ from: 0, to: 2 })
    expect(downloadDestination(view, 'ArrowUp', 2)).toEqual({ from: 2, to: 0 })
    expect(downloadDestination(view, 'ArrowDown', 99)).toBeUndefined()
    expect(downloadDestination(view, 'ArrowUp', NaN)).toBeUndefined()
    expect(downloadDestination(view, 'Escape', 2)).toBeUndefined()
  })

  it('已折叠的标题不能接收焦点，首尾定位跳过整批占位', () => {
    expect(validDownloadFocus(view, { index: 1, id: 'b' })).toBe(false)
    expect(downloadDestination(view, 'ArrowDown', 1)).toBeUndefined()
    const start = downloadBatches([...batch, job('a')], new Set(['pair']), false)
    const end = downloadBatches([job('a'), ...batch], new Set(['pair']), false)
    expect(downloadDestination(start, 'Home', 1)).toEqual({ from: 1, to: 1 })
    expect(downloadDestination(end, 'End', 0)).toEqual({ from: 0, to: 0 })
    expect(downloadDestination(end, 'ArrowDown', 0)).toBeUndefined()
    expect(downloadDestination(downloadBatches([], new Set(), false), 'Home', 0)).toBeUndefined()
  })
})
