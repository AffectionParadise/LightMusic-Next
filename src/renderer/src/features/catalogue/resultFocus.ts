import { type Result } from './catalogueResult'

const focusTargets = 'button:not(:disabled),[tabindex="0"],a[href]'
export function restoreResultFocus(node: HTMLDivElement, r: Result) {
  const point = r.focused
  const row = point && node.querySelector<HTMLElement>('[data-result-id="' + CSS.escape(point.key) + '"]')
  if (point && row) {
    node.scrollTop += row.getBoundingClientRect().top - node.getBoundingClientRect().top - point.offset
    const target = row.querySelectorAll<HTMLElement>(focusTargets)[point.part] ?? row
    target.focus({ preventScroll: true })
    return
  }
  if (point && r.kind === 'saved') {
    const entries = node.querySelectorAll<HTMLElement>('[data-favorite-key]')
    const neighbor = entries[Math.min(point.index, entries.length - 1)]
    const fallback =
      neighbor?.querySelector<HTMLElement>(focusTargets) ??
      document.querySelector<HTMLElement>('.favorite-tabs [aria-current]')
    fallback?.focus({ preventScroll: true })
    fallback?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    return
  }
  if (r.focusAt != null && r.focusAt >= 0)
    node.querySelectorAll<HTMLElement>(focusTargets)[r.focusAt]?.focus({ preventScroll: true })
}

// 位置和锚点取自同一批可见行。返回时优先恢复稳定编号，条目缺失时再选择相邻控件。
export function captureResultFocus(node: HTMLDivElement | null) {
  const active = document.activeElement
  const row = active?.closest<HTMLElement>('[data-result-id]')
  const y = node?.scrollTop || 0
  const focusAt = Array.from(node?.querySelectorAll(focusTargets) ?? []).findIndex(el => el === active)
  if (!row || !node?.contains(row)) return { y, focusAt, focused: undefined }
  return { y, focusAt, focused: {
    key: row.dataset.resultId!,
    index: Array.from(node.querySelectorAll('[data-result-id]')).indexOf(row),
    part: Array.from(row.querySelectorAll(focusTargets)).findIndex(el => el === active),
    offset: row.getBoundingClientRect().top - node.getBoundingClientRect().top
  }}
}
