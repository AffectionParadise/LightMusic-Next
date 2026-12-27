export type WallEntry = { id: string; key: string }
export type WallPath = readonly string[]

// A row owns its trailing gap too. Dropping in that gap means "after".
export function wallDragTarget(y: number, length: number, height: number) {
  if (y < 0 || y >= length * height) return
  const index = Math.floor(y / height)
  return { index, after: y - index * height >= (height - 2) / 2 }
}

export function wallEdgeSpeed(y: number, height: number) {
  if (height <= 0 || y < 0 || y >= height) return 0
  const edge = Math.min(height / 3, 48)
  const depth = 1 - Math.min(y, height - y) / edge
  if (depth <= 0) return 0
  return (y < height / 2 ? -1 : 1) * (85 + 970 * depth * depth)
}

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
export type WallPosition = {
  cursor: WallEntry; top: WallEntry; fraction: number; bottom?: boolean
  next?: WallEntry; previous?: WallEntry; below?: WallEntry
}

type WallView = {
  columns: number; stride: number; height: number; end: number
  layout?: ReturnType<typeof wallLayout>; offset?: number; period?: number
}

// A loop has several physical copies but only one accessible occurrence.
export function wallNearestRow(row: number, center: number, period: number) {
  return period ? row + Math.round((center - row) / period) * period : row
}

// When the rows grow or shrink, both ends of the scroll range must map
// exactly. With a different column count follow the first visible item.
export function wallScrollAfterResize(old: WallView, next: WallView, top: number, playing?: number, first?: number) {
  const row = top / old.stride
  const logical = old.offset && old.period ? Math.floor(row) % old.period : Math.floor(row)
  const slot = logical * old.columns
  const index = first ?? old.layout?.before(slot) ?? slot
  const nextRow = next.layout?.row(index) ?? Math.floor(index / next.columns)
  const sameGrid = old.columns === next.columns && old.layout === next.layout
  let target = (nextRow + (next.offset ?? 0) + row % 1) * next.stride
  if (!old.offset && !next.offset && old.end > 0 && first === undefined) {
    if (old.end - top < 1) target = next.end
    else if (sameGrid) target = top * next.end / old.end
  }
  // A shallow wall can otherwise land between two incomplete rows.
  if (next.height < 2 * next.stride) target = Math.round(target / next.stride) * next.stride
  if (playing !== undefined && playing >= 0) {
    const active = old.layout?.row(playing) ?? Math.floor(playing / old.columns)
    const center = (wallNearestRow(active, row + old.height / (2 * old.stride) - .5,
      old.offset ? old.period ?? 0 : 0) + .5) * old.stride
    if (center >= top && center <= top + old.height) {
      const dest = next.layout?.row(playing) ?? Math.floor(playing / next.columns)
      const start = wallNearestRow(dest, target / next.stride + next.height / (2 * next.stride) - .5,
        next.offset ? next.period ?? 0 : 0) * next.stride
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

// After a deletion keep the next surviving occurrence, or the preceding
// one at the tail. Queue duplicates must never match by recording id.
export function wallCursorAfterEdit(old: WallEntry[], items: WallEntry[], cursor: number, collection: string) {
  const selected = old[cursor]
  if (!selected || !items.length) return -1
  const kept = wallIndexOf(items, selected, collection)
  if (kept >= 0 || collection) return kept
  const remaining = new Map(items.map((entry, i) => [entry.key, i]))
  for (let i = cursor + 1; i < old.length; i++) {
    const next = remaining.get(old[i].key)
    if (next !== undefined) return next
  }
  for (let i = cursor - 1; i >= 0; i--) {
    const before = remaining.get(old[i].key)
    if (before !== undefined) return before
  }
  return -1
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
