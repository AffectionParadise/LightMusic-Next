import type { Job } from '../../../../shared/model'
import { selectionLimit } from './downloadListModel'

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
