import { expect, it, vi } from 'vitest'
import type { Job, Track } from '../../src/shared/model'
import { downloadJob, jobAction } from '../../src/renderer/src/features/library/downloadJob'
import {
  downloadBatches,
  downloadOrder,
  downloadResults,
  selectDownloadRange,
  selectionLimit
} from '../../src/renderer/src/features/library/downloadListModel'

const track: Track = {
  id: 't',
  title: '曲名',
  artist: '歌手',
  album: '专辑',
  duration: 20,
  format: 'mp3',
  source: 'KG'
}
const job = (id: string, patch?: Partial<Job>): Job => ({
  id,
  title: id,
  kind: 'music',
  state: '等待中',
  bytes: 0,
  total: 0,
  ...patch
})
const ids = (jobs: Job[]) => jobs.map((j) => j.id)

it('分组计数遵循同一搜索条件，默认队列尊重优先级且不改写快照', () => {
  const jobs = [
    job('a', { trackId: 't' }),
    job('b', { previousName: '歌手.mp3', priority: 3 }),
    job('c', { batchName: '歌手合集', state: '下载中' }),
    job('d', { state: '失败', artist: '歌手' }),
    job('e', { state: '已完成', fileName: 'other.mp3' })
  ]
  const result = downloadResults(jobs, { t: track }, ' 歌手 ', 'active', undefined, false)
  expect(ids(result.jobs)).toEqual(['c', 'b', 'a'])
  expect(result.counts).toEqual({ all: 4, active: 3, retry: 1, done: 0, skipped: 0 })
  expect(ids(jobs)).toEqual(['a', 'b', 'c', 'd', 'e'])
})

it('按数字标题、已知总量和接收字节排序，同值保留原序，不支持的排序项回退默认', () => {
  const jobs = [job('10', { bytes: 22 }), job('2', { total: 21 }), job('3', { total: 22 })]
  const sorted = (order: string) =>
    ids(downloadResults(jobs, {}, '', 'all', downloadOrder(order), true).jobs)
  expect(sorted('title/asc')).toEqual(['2', '3', '10'])
  expect(sorted('size/desc')).toEqual(['10', '3', '2'])
  expect(sorted('bad/desc')).toEqual(['3', '2', '10'])
  expect(ids(jobs)).toEqual(['10', '2', '3'])
})

it('分区默认视图只折叠同一状态的批次，单条搜索结果可操作', () => {
  const a = job('a', { batchId: 'x' })
  const b = job('b', { batchId: 'x' })
  const c = job('c', { batchId: 'x', state: '已完成', fileName: 'c.mp3' })
  const folded = new Set(['active/x'])
  const split = downloadBatches([a, b, c], folded, true)
  expect(ids(split.visible)).toEqual(['a', 'c'])
  expect(split.collapsed(a)).toBe(true)
  expect(split.collapsed(c)).toBe(false)
  expect(downloadBatches([a], folded, true).collapsed(a)).toBe(false)
  const merged = downloadBatches([a, b, c], folded, false)
  expect(merged.batches.get('x')).toEqual({ members: [a, b, c], completed: 1 })
})

it('跨过折叠标题时复选框与行、键盘的范围选择一致，不误选隐藏任务', () => {
  const a = job('a'),
    b = job('b', { batchId: 'x' }),
    c = job('c', { batchId: 'x' }),
    d = job('d')
  const view = downloadBatches([a, b, c, d], new Set(['x']), false)
  for (const mode of ['replace', 'toggle', 'check'] as const) {
    expect(selectDownloadRange(view, 2, 'a', [a], mode)).toEqual({ ids: new Set(['a', 'd']), anchor: 'a' })
  }
  expect(selectDownloadRange(view, 0, 'd', [a, b, c, d], 'uncheck')?.ids).toEqual(new Set(['b', 'c']))
  expect(selectDownloadRange(view, 1, 'a', [], 'replace')).toBeUndefined()
  expect(selectDownloadRange(view, 2, 'b', [], 'check')).toEqual({ ids: new Set(['d']), anchor: 'd' })
})

it('范围超过命令上限时保持原选择，不提交部分任务', () => {
  const jobs = Array.from({ length: selectionLimit + 1 }, (_, i) => job(String(i)))
  const view = downloadBatches(jobs, new Set(), false)
  expect(selectDownloadRange(view, selectionLimit - 1, '0', [], 'replace')?.ids.size).toBe(selectionLimit)
  expect(selectDownloadRange(view, selectionLimit, '0', [jobs[0]], 'check')).toBeUndefined()
})

it('行和菜单共用文件状态，文件变化及歌词任务不能直接播放', () => {
  const done = job('a', { state: '已完成', fileName: 'a.mp3' })
  expect(downloadJob(done, undefined, true)).toMatchObject({
    playable: true,
    name: 'a.mp3',
    status: 'Complete'
  })
  expect(downloadJob({ ...done, integrity: 'changed' }, undefined, false)).toMatchObject({
    playable: false,
    linked: false,
    status: '文件已变化'
  })
  expect(downloadJob({ ...done, integrity: 'missing' }, undefined, true).status).toBe('Missing')
  expect(downloadJob({ ...done, kind: 'lyrics' }, undefined, true).playable).toBe(false)
})

it('处理中、已指定换源和非音频任务不再提供换源动作', () => {
  const cancelled = job('a', { state: '已取消' })
  expect(downloadJob(cancelled, track, false)).toMatchObject({ restart: true, match: true })
  expect(downloadJob({ ...cancelled, busy: true }, track, true)).toMatchObject({
    restart: false,
    match: false
  })
  expect(downloadJob({ ...cancelled, kind: 'video' }, track, false).match).toBe(false)
  expect(downloadJob({ ...cancelled, matchOnly: true }, track, false).match).toBe(false)
})

it('批量命令只提交可操作任务，空集合不发送指令', () => {
  const jobs = [job('a'), job('b', { state: '失败' }), job('c', { state: '下载中', phase: 'publish' })]
  const send = vi.fn()
  jobAction(jobs, 'resume', send).run()
  expect(send).not.toHaveBeenCalled()
  jobAction(jobs, 'pause', send).run()
  expect(send).toHaveBeenLastCalledWith({ type: 'downloadCenter', operation: 'pause', jobIds: ['a'] })
  jobAction(jobs, 'remove', send).run()
  expect(send).toHaveBeenLastCalledWith({ type: 'manageJobs', action: 'remove', jobIds: ['b'] })
})
