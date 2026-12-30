import { openFoldedGroup } from '@/components/modal/settings/kit/FoldedGroup'
import { regularMatches } from './RegularControls'

const rowSelector = '.st-row, .lm-tune-words'

function visibleMatches(root, needle) {
  return [...root.querySelectorAll(rowSelector)].filter(row => {
    if (!row.clientHeight || row.closest('[inert]')) return false
    const title = row.querySelector('span[id$="_label"], .truncate, span, .lm-words-label > label')
    return (title?.textContent || row.innerText.split('\n')[0]).toLowerCase().includes(needle)
  })
}

function affectsRows(change) {
  if (change.type === 'attributes') return true
  return [...change.addedNodes, ...change.removedNodes].some(node =>
    node.nodeType === Node.ELEMENT_NODE && (node.matches(rowSelector) || node.querySelector(rowSelector)))
}

// 命中项属于本次查找。折叠时保留循环顺序，但不在隐藏行上留框，也不抢回用户刚收起的组。
export function parameterSearch(root, mode, port, revealConsole, instant) {
  const regular = mode === 'normal'
  let target, marked, pending
  const mark = row => {
    if (marked === row) return
    marked?.removeAttribute('data-found')
    marked = row
    if (marked) marked.dataset.found = ''
  }
  const closed = () => target?.closest('[data-settings-fold]')?.querySelector(':scope > button[aria-expanded="false"]')
  const repaint = () => mark(closed() || target?.closest('[inert]') ? null : target)
  function align(searchId, animate = false) {
    if (!marked || pending?.searchId !== searchId || !root.contains(marked)) return
    // 缩放时按原命中行重新测量，不推进序号。超高的选项优先露出名称和控件的起点。
    const rect = marked.getBoundingClientRect()
    const inset = Math.max(8, (root.clientHeight - rect.height) / 2)
    const top = root.scrollTop + rect.top - root.getBoundingClientRect().top - root.clientTop - inset
    root.scrollTo({ top, behavior: animate && !instant ? 'smooth' : 'instant' })
  }
  const stop = () => {
    pending = null
    if (target && !instant) root.scrollTo({ top: root.scrollTop, behavior: 'instant' })
  }
  const clear = () => {
    stop()
    observer.disconnect()
    target = null
    mark(null)
  }
  const observer = new MutationObserver(changes => {
    if (regular) {
      if (closed()) stop()
      repaint()
    } else if (pending && changes.some(affectsRows)) {
      find(pending, true)
    }
  })
  function find(request, refresh = false) {
    const { findParameter, step, searchId } = request
    const needle = findParameter.trim().toLowerCase()
    const rows = !needle ? [] : regular ? regularMatches(root, needle) : visibleMatches(root, needle)
    const from = rows.indexOf(target)
    const index = !rows.length ? -1 : refresh && from >= 0 ? from
      : !step || from < 0 ? 0 : (from + step + rows.length) % rows.length
    const next = rows[index]
    if (!needle) clear()
    else {
      if (target !== next) {
        stop()
        mark(null)
        target = next
      }
      pending = request
      if (!rows.length && !refresh && revealConsole.current) {
        revealConsole.current(() => { if (pending === request) find(request, true) })
        return
      }
      observer.observe(root, {
        subtree: true, childList: !regular, attributeFilter: regular ? ['aria-expanded', 'inert'] : ['inert', 'hidden']
      })
      if (next && (!refresh || from < 0)) {
        const reveal = () => {
          if (pending !== request || target !== next || !root.contains(next)) return
          repaint()
          align(searchId, true)
        }
        const fold = regular && next.closest('[data-settings-fold]')
        if (fold) openFoldedGroup(fold, reveal)
        else reveal()
      }
    }
    port.postMessage({ searchId, matchIndex: index + 1, matchCount: rows.length })
  }
  return { find, clear, stop, align }
}
