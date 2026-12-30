import { pickRows } from '../../ui/listKeys'

export type Comparison = { groups: string[][]; skipped: number }
export type Exclusion = [string, string]
export const exclusionsPerPage = 30

function isIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(id => typeof id === 'string' && id.length > 0)
}

export function readComparison(text: string): Comparison {
  const result = JSON.parse(text)
  if (!Array.isArray(result?.groups) || !result.groups.every(isIds) ||
      !Number.isSafeInteger(result.skipped) || result.skipped < 0) throw Error('invalid')
  return { groups: result.groups, skipped: result.skipped }
}

export function readExclusions(text: string): Exclusion[] {
  const rows = JSON.parse(text)
  if (!Array.isArray(rows) || !rows.every(row => Array.isArray(row) && row.length === 2 &&
      typeof row[0] === 'string' && !!row[0] && typeof row[1] === 'string')) throw Error('invalid')
  return rows
}

// 重扫或移除文件后，显示、焦点和批量操作必须共用仍在本地曲库的同一组行。
export function visibleGroups(groups: string[][], local: ReadonlySet<string>) {
  return groups.map(ids => [...new Set(ids.filter(id => local.has(id)))]).filter(group => group.length > 1)
}

export function carePage(index: number, total: number) {
  return Math.max(0, Math.min(index, total - 1))
}

export function selectCareFiles(
  group: string[], selected: string[], anchor: string, id: string,
  shift: boolean, toggle: boolean, origin?: string
) {
  const indices = new Map(group.map((item, i) => [item, i]))
  const target = indices.get(id)
  if (target == null) return
  const picked = selected.flatMap(item => {
    const index = indices.get(item)
    return index === undefined ? [] : [index]
  })
  // 键盘首次扩选从焦点行起算。鼠标没有有效锚点时按单击或复选框切换处理。
  const start = (picked.length ? indices.get(anchor) : undefined) ?? (origin ? indices.get(origin) : undefined)
  const ref = { current: start ?? target }
  const next = pickRows(picked, target, ref, shift && start != null, toggle)
  return { anchor: group[ref.current], selected: next.map(i => group[i]) }
}
