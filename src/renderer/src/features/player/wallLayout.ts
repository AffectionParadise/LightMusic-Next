type WallEntry = { id: string; key: string }
export type WallPath = readonly string[]

// Only a scan root gives us a trustworthy common ancestor. Legacy records
// without it remain distinct even if their displayed folder names coincide.
export function wallDirectory(t: { folder?: string; folderRoot?: string; folderId?: string }, path: WallPath, other: string) {
  const names = t.folderRoot ? t.folder?.split('/').filter(Boolean) : undefined
  const labels = names?.length ? names : [t.folder || other]
  const root = t.folderRoot ? 'root:' + t.folderRoot : 'leaf:' + (t.folderId || t.folder || '')
  const at = [...labels]
  at[0] = root
  if (path.some((segment,i) => segment !== at[i])) return null
  if (path.length === at.length) return 'track'
  const folder = at.slice(0,path.length + 1)
  return { folder, key: JSON.stringify(folder), label: labels[path.length] }
}
export type WallPosition = { cursor: WallEntry; top: WallEntry; fraction: number }

type WallView = { columns: number; stride: number; height: number; end: number }

// When the rows grow or shrink, both ends of the scroll range must map
// exactly. With a different column count follow the first visible item.
export function wallScrollAfterResize(old: WallView, next: WallView, top: number, playing?: number) {
  const row = top / old.stride
  let target = old.columns === next.columns && old.end > 0
    ? top * next.end / old.end
    : (Math.floor(Math.floor(row) * old.columns / next.columns) + row % 1) * next.stride
  // A shallow wall can otherwise land between two incomplete rows.
  if (next.height < 2 * next.stride) target = Math.round(target / next.stride) * next.stride
  if (playing !== undefined) {
    const center = (Math.floor(playing / old.columns) + 0.5) * old.stride
    if (center >= top && center <= top + old.height) {
      const start = Math.floor(playing / next.columns) * next.stride
      // If the selection would be clipped, start on a complete row. A
      // minimal pixel shift can leave an orphaned caption along the top.
      const rows = Math.max(1, Math.floor(next.height / next.stride))
      if (target + next.height < start + next.stride) target = start - (rows - 1) * next.stride
      else if (target > start) target = start
    }
  }
  return Math.max(0, Math.min(next.end, target))
}

// Queue keys identify individual occurrences. Collection keys are indices,
// so only use a changed position if the recording itself is unambiguous.
export function wallIndexOf(items: readonly WallEntry[], entry: WallEntry, collection: string) {
  const exact = items.findIndex(t => t.key === entry.key && t.id === entry.id)
  if (exact >= 0 || !collection) return exact
  const found = items.findIndex(t => t.id === entry.id)
  return found >= 0 && !items.some((t, i) => i !== found && t.id === entry.id) ? found : -1
}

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
