import { useState, useRef, useEffect } from 'react'

export function useRecentSearches(hasHistory: boolean) {
  const [recent, showRecent] = useState(false)
  const historyButton = useRef<HTMLButtonElement>(null)
  const showHistory = hasHistory && recent
  useEffect(() => {
    if (!showHistory) return
    function dismiss(e: Event) {
      if (!(e.target as Element).closest('.lookup-recent, .lookup-history, .lookup-chip-menu')) showRecent(false)
    }
    function escape(e: KeyboardEvent) {
      if (!(e.target instanceof Element) || !e.target.closest('.lookup-history, .lookup-recent')) return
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
