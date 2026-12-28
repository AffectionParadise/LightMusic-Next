import { inQueue, jobGroup, queueOrder } from '../../../../shared/downloadCenter'
import type { Job, State } from '../../../../shared/model'
import { audioLevels, deliveredLevel } from '../../../../shared/quality'
import { downloadCredits } from '../../../../shared/trackCredits'

export const groups = ['all', 'active', 'retry', 'done', 'skipped'] as const
export type Group = (typeof groups)[number]
const fields = ['title', 'size', 'status', 'addedAt', 'finishedAt', 'quality'] as const
export type Order = (typeof fields)[number]
type Sort = { key: Order; desc: boolean }
export type SelectionMode = 'replace' | 'toggle' | 'check' | 'uncheck'
export const selectionLimit = 10000

export function downloadOrder(value?: string) {
  const [field, dir] = (value || '').split('/')
  const key = fields.find((k) => k === field)
  return key ? { key, desc: dir === 'desc' } : undefined
}

export const sizeOf = (j: Job) => j.total || j.bytes
const rank = (j: Job) => groups.indexOf(jobGroup(j))

function comparator(key: Order, en: boolean) {
  if (key === 'title') {
    const collator = new Intl.Collator(en ? 'en' : 'zh-CN', { numeric: true })
    return (a: Job, b: Job) => collator.compare(a.title, b.title)
  }
  const value = (job: Job) => {
    switch (key) {
      case 'addedAt':
      case 'finishedAt':
        return job[key] || 0
      case 'quality': {
        const level = deliveredLevel(job.actualQuality)
        return level === undefined ? -1 : audioLevels.indexOf(level)
      }
      case 'size':
        return sizeOf(job)
      case 'status':
        return rank(job)
    }
  }
  return (a: Job, b: Job) => value(a) - value(b)
}

// 各标签计数取自同一组搜索结果。仅在默认队列视图按下载优先级调整显示顺序。
export function downloadResults(
  source: Job[],
  tracks: State['tracks'],
  query: string,
  scope: Group,
  order: Sort | undefined,
  en: boolean
) {
  const q = query.trim().toLowerCase()
  const counts = { all: 0, active: 0, done: 0, retry: 0, skipped: 0 }
  const jobs = source.filter((j) => {
    if (q) {
      const track = tracks[j.trackId || j.id]
      const recording = downloadCredits(j, track)
      if (
        ![
          recording.title,
          j.fileName,
          j.previousName,
          j.format,
          j.actualSource,
          j.originalSource,
          recording.artist,
          recording.album,
          j.batchName,
          track?.album,
          track?.artist
        ].some((v) => v?.toLowerCase().includes(q))
      )
        return false
    }
    const group = jobGroup(j)
    counts[group]++
    counts.all++
    return scope === 'all' || scope === group
  })
  if (order) {
    const compare = comparator(order.key, en)
    jobs.sort(order.desc ? (a, b) => compare(b, a) : compare)
  } else if (scope === 'active' || scope === 'all') {
    const others = jobs.filter((j) => !inQueue(j)).sort((a, b) => rank(a) - rank(b))
    return { jobs: [...queueOrder(jobs), ...others], counts }
  }
  return { jobs, counts }
}

export function downloadBatches(jobs: Job[], folded: ReadonlySet<string>, sections: boolean) {
  const batches = new Map<string, { members: Job[]; completed: number }>()
  // 全部任务的默认视图按状态分区，同一批次可同时在队列和完成区出现。
  const keyOf = (j: Job) => (sections && j.batchId ? jobGroup(j) + '/' + j.batchId : j.batchId || '')
  for (const job of jobs) {
    if (!job.batchId) continue
    const key = keyOf(job)
    let batch = batches.get(key)
    if (!batch) {
      batch = { members: [], completed: 0 }
      batches.set(key, batch)
    }
    batch.members.push(job)
    if (jobGroup(job) === 'done') batch.completed++
  }
  const collapsed = (job: Job) => {
    if (!job.batchId) return false
    const key = keyOf(job)
    return folded.has(key) && (batches.get(key)?.members.length ?? 0) > 1
  }
  // 折叠时只保留标题占位。筛选后仅剩一条的批次应直接显示任务。
  const visible = jobs.filter((job) => !collapsed(job) || batches.get(keyOf(job))?.members[0] === job)
  return { batches, visible, keyOf, collapsed }
}

// 行、键盘和复选框使用相同的可见区间。只有显式选择整组或全部才新增折叠的任务。
export function selectDownloadRange(
  view: Pick<ReturnType<typeof downloadBatches>, 'visible' | 'collapsed'>,
  index: number,
  anchor: string,
  selected: Job[],
  mode: SelectionMode
) {
  const { visible, collapsed } = view
  const target = visible[index]
  if (!target || collapsed(target)) return
  const from = anchor ? visible.findIndex((j) => j.id === anchor && !collapsed(j)) : -1
  const start = from < 0 ? index : from
  const next = new Set(mode === 'replace' ? [] : selected.map((j) => j.id))
  const remove = mode === 'uncheck' || (mode === 'toggle' && from < 0 && next.has(target.id))
  for (let i = Math.min(start, index); i <= Math.max(start, index); i++) {
    const job = visible[i]
    if (collapsed(job)) continue
    if (remove) next.delete(job.id)
    else next.add(job.id)
    if (next.size > selectionLimit) return
  }
  return { ids: next, anchor: from < 0 ? target.id : anchor }
}
