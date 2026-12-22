// List commands must not absorb AltGr, player bindings or modified Delete.
export function listPrimary(e: KeyboardEvent) {
  return e.ctrlKey !== e.metaKey && !e.altKey && !e.shiftKey && !e.getModifierState('AltGraph')
}

export function listDelete(e: KeyboardEvent) {
  return e.key === 'Delete' && !e.repeat && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey
}

export function rowDestination(key: string, index: number, count: number) {
  if (!count) return
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key === 'ArrowDown') return Math.min(count - 1, index + 1)
  if (key === 'ArrowUp') return Math.max(0, index - 1)
}

// Preserve the anchor when reversing direction. Ctrl+Shift adds a range to the
// existing selection, whereas Shift alone replaces it.
export function pickRows(
  selected: number[],
  index: number,
  anchor: { current: number },
  shift: boolean,
  toggle: boolean
) {
  if (shift) {
    const start = Math.min(anchor.current, index)
    const range = Array.from({ length: Math.abs(anchor.current - index) + 1 }, (_, i) => start + i)
    return toggle ? Array.from(new Set([...selected, ...range])) : range
  }
  anchor.current = index
  if (!toggle) return [index]
  return selected.includes(index) ? selected.filter((i) => i !== index) : [...selected, index]
}
