import { describe, expect, it } from 'vitest'
import type { Job } from '../../src/shared/model'
import { invertDownloads, selectDownloadGroup, toggleAllDownloads } from '../../src/renderer/src/features/library/downloadListInteractionModel'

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
