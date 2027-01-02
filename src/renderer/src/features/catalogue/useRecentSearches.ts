import { useState, useRef, useEffect, useLayoutEffect, type RefObject } from 'react'

export function useRecentSearches(hasResults: boolean, hasHistory: boolean, input: RefObject<HTMLInputElement | null>) {
  const [recent, showRecent] = useState(false)
  const historyButton = useRef<HTMLButtonElement>(null)
  const showHistory = hasResults && hasHistory && recent
  useLayoutEffect(() => {
    if (hasHistory) return
    showRecent(false)
    // 确认后历史入口和列表会一起退场。只接回本页历史区仍持有的焦点。
    const field = input.current
    const active = document.activeElement
    if (active?.closest('.history-block, .lookup-history') && field?.closest('.search-page')?.contains(active))
      field.focus()
  }, [hasHistory, input])
  useEffect(() => {
    if (!showHistory) return
    function dismiss(e: Event) {
      // 清空确认框临时接管焦点，取消时原列表应保留滚动位置和触发按钮。
      if (e.target instanceof Element && !e.target.closest('.lookup-recent, .lookup-history, .lookup-chip-menu, dialog.decision[open]'))
        showRecent(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.isComposing || !(e.target instanceof Element) || !e.target.closest('.lookup-history, .lookup-recent')) return
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        const items = Array.from(
          document.querySelectorAll<HTMLButtonElement>('.lookup-recent .lookup-keyword')
        )
        const row = e.target.closest('.lookup-chip')
        const index = items.findIndex((item) => item.parentElement === row)
        const next = e.key === 'ArrowDown' ? index + 1 : index <= 0 ? items.length - 1 : index - 1
        items[next % items.length]?.focus()
        return
      }
      if (e.key !== 'Escape') return
      e.stopPropagation()
      e.preventDefault()
      showRecent(false)
      historyButton.current?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape, true)
    }
  }, [showHistory])
  return { showHistory, showRecent, historyButton }
}
