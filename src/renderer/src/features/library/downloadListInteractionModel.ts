import type { Job } from '../../../../shared/model'
import { rowDestination } from '../../ui/listKeys'
import { selectionLimit, type downloadBatches } from './downloadListModel'

/** 全选和取消全选共用当前可见任务，避免组件入口各自解释选中状态。 */
export function toggleAllDownloads(
  jobs: readonly Job[],
  selected: ReadonlySet<string>,
  limit = selectionLimit
) {
  if (jobs.length > limit) return
  const all = jobs.length > 0 && jobs.every((job) => selected.has(job.id))
  return new Set(all ? [] : jobs.map((job) => job.id))
}

/** 反选时只返回未选任务，并在超过批量操作上限时拒绝改变原选择。 */
export function invertDownloads(
  jobs: readonly Job[],
  selected: ReadonlySet<string>,
  limit = selectionLimit
) {
  const ids = jobs.filter((job) => !selected.has(job.id)).map((job) => job.id)
  if (ids.length > limit) return
  return new Set(ids)
}

/** 分组选择保持原顺序，超过上限时让调用方保留当前选区。 */
export function selectDownloadGroup(members: readonly Job[], limit = selectionLimit) {
  if (members.length > limit) return
  return new Set(members.map((job) => job.id))
}

type DownloadView = Pick<ReturnType<typeof downloadBatches>, 'visible' | 'collapsed'>
type Destination = { index: number; id: string }

// 滚动前后的同一索引可能已属于另一条任务，折叠标题也不能接收任务焦点。
export function validDownloadFocus(view: DownloadView, target: Destination) {
  const job = view.visible[target.index]
  return job?.id === target.id && !view.collapsed(job)
}

export function downloadDestination(
  view: DownloadView,
  key: string,
  index: number,
  pending?: Destination
) {
  const { visible, collapsed } = view
  const from = pending && validDownloadFocus(view, pending) ? pending.index : index
  if (!visible[from] || collapsed(visible[from])) return
  let to = rowDestination(key, from, visible.length)
  if (to === undefined) return
  const direction = key === 'ArrowUp' || key === 'End' ? -1 : 1
  while (visible[to] && collapsed(visible[to])) to += direction
  if (visible[to]) return { from, to }
}
