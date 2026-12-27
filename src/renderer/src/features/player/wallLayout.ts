// Twelve slots per block, as in the Bravais controls. Empty slots must never
// consume a recording or introduce a focusable placeholder in the virtual wall.
export function wallLayout(windows: number, columns: number) {
  const gaps = [3, 9, 5, 1, 7, 11].slice(0, windows)
  const filled = Array.from({ length: 12 }, (_, i) => i).filter(i => !gaps.includes(i))
  const slot = (i: number) => i < 0 ? -1 : Math.floor(i / filled.length) * 12 + filled[i % filled.length]
  const before = (position: number) =>
    Math.floor(position / 12) * filled.length + filled.filter(n => n < position % 12).length
  const row = (i: number) => Math.floor(slot(i) / columns)
  function vertical(i: number, change: number) {
    const target = (row(i) + change) * columns
    if (target < 0) return 0
    const preferred = slot(i) + change * columns
    return Math.max(before(target), Math.min(before(preferred), before(target + columns) - 1))
  }
  return { slot, before, row, vertical }
}
