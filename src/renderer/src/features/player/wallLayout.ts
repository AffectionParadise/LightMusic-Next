import { isQueueSuffix } from '../../../../core/queue'
import type { listeningOptions } from '../../../../shared/listeningOptions'

export type WallEntry = { id: string; key: string }
export type WallPath = readonly string[]

// 密度只调整排版目标。视口高度仍限制整张封面和标题占位，边缘缩放只影响卡片内部。
export function wallGeometry(
  width: number, height: number, font: number, gap: number,
  density: typeof listeningOptions.wallDensity, captions: boolean, lattice: boolean, bravais: boolean
) {
  const scale = density === 'compact' ? 0.8 : density === 'spacious' ? 1.25 : 1
  const sideTitle = captions && height < font * 8 + gap * 2
  const captionHeight = height < font * 8 + gap * 2 ? 0 : Math.ceil(font * 1.55) + 6
  const caption = captions ? captionHeight : 0
  const available = Math.max(62, height - gap - caption)
  const maxCell = 160 * scale
  const cell = Math.min(maxCell, Math.max(102, width / 10.9) * scale, available)
  const columns = sideTitle ? Math.max(1, Math.floor((width - gap) / (font * 11 * scale))) :
    lattice ? Math.max(2, Math.ceil((width - gap) / Math.min(maxCell, available))) :
    Math.max(3, Math.round((width - gap) / cell), Math.ceil((width - gap) / available))
  const stagger = bravais ? 0.5 : 0
  const pitch = Math.max(gap + 1, Math.floor((width - gap) / (columns + stagger)))
  const stride = sideTitle ? Math.min(available, Math.ceil(font * 5.5 * scale)) : pitch + caption
  return { sideTitle, caption, captionHeight, maxCell, columns, stagger, pitch, stride }
}

// 随机、插播和回退会让待播项分散在队列各处。按位置键排除已排程项，保留原始队列顺序。
export function wallRadioEntries(entries: WallEntry[], current?: string, upcoming?: string[]) {
  if (!current) return entries
  const index = entries.findIndex(item => item.key === current)
  if (index < 0) return entries
  // 旧快照缺少计划时才按当前项截断。已确定没有待播时保留整轮。
  if (!upcoming) return index === entries.length - 1 ? entries : entries.slice(0, index + 1)
  if (!upcoming.length) return entries
  const end = entries.length - upcoming.length
  if (index < end && isQueueSuffix(entries, upcoming)) return entries.slice(0, end)
  const pending = new Set(upcoming)
  return entries.filter(item => item.key === current || !pending.has(item.key))
}

// 行包含末尾间距，拖放到间距表示插在该行之后。
export function wallDragTarget(y: number, length: number, height: number, gap = 2) {
  if (y < 0 || y >= length * height) return
  const index = Math.floor(y / height)
  return { index, after: y - index * height >= (height - gap) / 2 }
}

export function wallEdgeSpeed(y: number, height: number) {
  if (height <= 0 || y < 0 || y >= height) return 0
  const edge = Math.min(height / 3, 48)
  const depth = 1 - Math.min(y, height - y) / edge
  if (depth <= 0) return 0
  return (y < height / 2 ? -1 : 1) * (85 + 970 * depth * depth)
}

// 仅扫描根目录能确定公共上级，缺少根目录的旧记录即使显示同名也保持独立。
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

// 循环可有多个实体副本，但只提供一个无障碍目标。
export function wallNearestRow(row: number, center: number, period: number) {
  return period ? row + Math.round((center - row) / period) * period : row
}

// 行高变化时精确映射滚动范围两端，列数变化时跟随首个可见项。
export function wallScrollAfterResize(
  old: WallView, next: WallView, top: number, playing?: number, edit?: { first: number; previousPlaying: number }
) {
  const row = top / old.stride
  const logical = old.offset && old.period ? Math.floor(row) % old.period : Math.floor(row)
  const slot = logical * old.columns
  const index = edit?.first ?? old.layout?.before(slot) ?? slot
  const nextRow = next.layout?.row(index) ?? Math.floor(index / next.columns)
  // 往返其他布局会重新生成排版函数。几何相同就不吸附整行，保留离开时的行内偏移。
  const sameGrid = old.columns === next.columns && old.layout?.windows === next.layout?.windows
  const resized = !sameGrid || old.stride !== next.stride || old.height !== next.height
  let target = (nextRow + (next.offset ?? 0) + row % 1) * next.stride
  if (!old.offset && !next.offset && old.end > 0 && !edit && resized) {
    if (old.end - top < 1) target = next.end
    else if (sameGrid) target = top * next.end / old.end
  }
  // 仅在尺寸变化时对齐整行。编辑队尾、往返筛选都应保留手动滚动的行内偏移。
  if (resized && next.height < 2 * next.stride) target = Math.round(target / next.stride) * next.stride
  const previous = edit?.previousPlaying ?? playing
  if (playing !== undefined && playing >= 0 && previous !== undefined && previous >= 0 &&
      (resized || previous !== playing || Math.abs(target - top) > 1)) {
    // 拖动后同一队列项的序号可能改变。只跟随原来可见的当前项，避免把正在浏览的用户拉回去。
    const active = old.layout?.row(previous) ?? Math.floor(previous / old.columns)
    const center = (wallNearestRow(active, row + old.height / (2 * old.stride) - .5,
      old.offset ? old.period ?? 0 : 0) + .5) * old.stride
    if (center >= top && center <= top + old.height) {
      const dest = next.layout?.row(playing) ?? Math.floor(playing / next.columns)
      const start = wallNearestRow(dest, target / next.stride + next.height / (2 * next.stride) - .5,
        next.offset ? next.period ?? 0 : 0) * next.stride
      // 选中项会被裁剪时从完整行开始，微小位移可能在顶部残留孤立标题。
      const rows = Math.max(1, Math.floor(next.height / next.stride))
      if (target + next.height < start + next.stride) target = start - (rows - 1) * next.stride
      else if (target > start) target = start
    }
  }
  return Math.max(0, Math.min(next.end, target))
}

// 队列键标识具体位置。集合键为索引，仅在录音无歧义时接受变更后的位置。
export function wallIndexOf(items: readonly WallEntry[], entry: WallEntry, collection: string) {
  const exact = items.findIndex(t => t.key === entry.key && t.id === entry.id)
  if (exact >= 0 || !collection) return exact
  const found = items.findIndex(t => t.id === entry.id)
  return found >= 0 && !items.some((t, i) => i !== found && t.id === entry.id) ? found : -1
}

// 删除后优先保留下一个仍存在的位置，末尾则取前项。重复队列项不能按录音编号匹配。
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

// 沿用 Bravais 控件每块十二格。空格不消耗录音，也不在虚拟墙中生成可聚焦占位。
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
  return { slot, before, row, vertical, windows }
}
