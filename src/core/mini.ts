import type { Rect } from './layout'
import { stepVolume } from './volume'
// 88 DIP strip with an 11 DIP cover and 9–12 DIP side insets. Keep the
// outer curve fixed as the drawer expands or the strip is resized.
export const miniRadius = 20

// Electron takes the union of DIP rectangles. Nested bands keep fractional
// scaling from opening seams between rows and keep the central edge full height.
export function miniShape(width: number, height: number, curve = miniRadius, fringe = 0): Rect[] {
  const radius = Math.min(curve, Math.floor(Math.min(width, height) / 2))
  const bands: Rect[] = []
  let last = Infinity
  for (let y = 0; y <= radius; y++) {
    const dy = Math.max(0, radius - y - 0.5)
    const inset = Math.max(0, Math.round(radius - Math.sqrt((radius + fringe) ** 2 - dy ** 2)))
    if (inset === last) continue
    bands.push({ x: inset, y, width: width - 2 * inset, height: height - 2 * y })
    last = inset
    if (!inset) break
  }
  return bands
}

export const miniEdges = ['free', 'top', 'bottom', 'left', 'right'] as const
export const miniWidths = [340, 400, 460, 540, 640]
export const miniLimits = {
  miniWidth: [340, 640],
  miniPosition: [0, 1000],
  miniHideDelay: [200, 3000],
  miniPeekSize: [6, 24],
  miniLyricSize: [11, 18],
  islandLyricSize: [11, 22],
  miniVolumeStep: [0, 10],
  miniQueueRows: [3, 8]
} satisfies Record<string, [number, number]>
export type MiniAnchor = { miniEdge: string; miniPosition: number; miniWidth: number }
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
export function miniWheelVolume(volume: number, deltaY: number, step: number) {
  if (!step || !deltaY) return undefined
  return stepVolume(volume, -Math.sign(deltaY) * step)
}
export function miniAnchor(area: Rect, window: Rect): MiniAnchor {
  const dx = window.x - area.x,
    dy = window.y - area.y
  const rw = area.width - window.width,
    rh = area.height - window.height
  const distances = [12, Math.abs(dy), Math.abs(rh - dy), Math.abs(dx), Math.abs(rw - dx)]
  let edge = 0
  for (let i = 1; i < distances.length; i++) if (distances[i] <= distances[edge]) edge = i
  const ratio = edge >= 3 ? dy / Math.max(1, rh) : dx / Math.max(1, rw)
  return {
    miniEdge: miniEdges[edge],
    miniPosition: clamp(Math.round(1000 * ratio), 0, 1000),
    miniWidth: clamp(window.width, ...miniLimits.miniWidth)
  }
}
export function miniBounds(area: Rect, window: Rect, anchor: MiniAnchor): Rect {
  const width = Math.min(area.width, clamp(Math.round(anchor.miniWidth), ...miniLimits.miniWidth))
  const height = Math.min(area.height, 88)
  const dx = area.width - width,
    dy = area.height - height
  const ratio = clamp(anchor.miniPosition, 0, 1000) / 1000
  let x = clamp(window.x - area.x, 0, dx),
    y = clamp(window.y - area.y, 0, dy)
  const edge = anchor.miniEdge
  if (edge === 'top' || edge === 'bottom') {
    x = Math.round(dx * ratio)
    y = edge === 'top' ? 0 : dy
  }
  if (edge === 'left' || edge === 'right') {
    x = edge === 'left' ? 0 : dx
    y = Math.round(dy * ratio)
  }
  return { x: area.x + x, y: area.y + y, width, height }
}

type MiniDisplay = { id: number; workArea: Rect }

export function miniDisplayReady({ workArea: a }: MiniDisplay) {
  return [a.x, a.y, a.width, a.height].every(Number.isSafeInteger) &&
    a.width >= miniLimits.miniWidth[0] && a.height >= 88
}

// Electron reports work areas and window bounds in DIP, including negative
// origins. Keep a free window's relative position on a monitor that changed DPI.
export function miniPlacement(
  saved: Rect | undefined,
  displays: MiniDisplay[],
  fallback: Rect,
  anchor: MiniAnchor,
  previous?: MiniDisplay
) {
  const usable = displays.filter(miniDisplayReady)
  const primary = usable.find(({ workArea: a }) => a.x === fallback.x && a.y === fallback.y)?.workArea ??
    usable[0]?.workArea ?? fallback
  const center = () => miniBounds(primary, {
    x: primary.x + Math.round((primary.width - anchor.miniWidth) / 2),
    y: primary.y + Math.round((primary.height - 88) / 2),
    width: anchor.miniWidth, height: 88
  }, anchor)
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(Number.isSafeInteger) ||
      saved.width <= 0 || saved.height <= 0) return center()
  if (previous) {
    const area = usable.find((d) => d.id === previous.id)?.workArea
    if (!area) return center()
    const old = previous.workArea
    const position = (offset: number, span: number, next: number) =>
      Math.round(clamp(offset / Math.max(1, span), 0, 1) * Math.max(0, next))
    return miniBounds(area, {
      ...saved,
      x: area.x + position(saved.x - old.x, old.width - saved.width, area.width - anchor.miniWidth),
      y: area.y + position(saved.y - old.y, old.height - saved.height, area.height - 88)
    }, anchor)
  }
  let best: Rect | undefined
  let pixels = 0
  for (const { workArea: area } of usable) {
    const width = Math.min(saved.x + saved.width, area.x + area.width) - Math.max(saved.x, area.x)
    const height = Math.min(saved.y + saved.height, area.y + area.height) - Math.max(saved.y, area.y)
    if (width >= 48 && height >= 24 && width * height > pixels) {
      pixels = width * height
      best = area
    }
  }
  return best ? miniBounds(best, saved, anchor) : center()
}

// Native bounds may round outward by a DIP at each edge on fractional scales.
export function miniVisible(rect: Rect, displays: MiniDisplay[]) {
  return rect.width >= 338 && rect.height >= 86 && displays.some(({ workArea: area }) =>
    rect.x >= area.x - 2 && rect.y >= area.y - 2 &&
    rect.x + rect.width <= area.x + area.width + 2 && rect.y + rect.height <= area.y + area.height + 2)
}
export const miniPanels = ['queue', 'playback', 'window', 'lyrics', 'tools'] as const
export type MiniPanel = (typeof miniPanels)[number]
export type MiniLayout = { panel: MiniPanel | null; above: boolean; panelHeight: number; nativeCorners: boolean }
// Native bounds changes involve the compositor. Avoid resizing at twice the
// refresh rate on 60 Hz screens and bound system calls on high-refresh ones.
export function miniFrameInterval(hz: number) {
  return hz > 0 ? Math.max(8, Math.min(16, Math.floor(1000 / hz))) : 16
}
// Keep a bottom-anchored reveal aligned to whole pixels at fractional scaling.
export function miniHeightStep(scale: number) {
  return [1, 2, 3, 4].find((n) => Number.isInteger(n * scale)) ?? 1
}
const panelHeights = { playback: 212, window: 244, lyrics: 204, tools: 180 }
export function miniFrame(area: Rect, base: Rect, panel: MiniPanel | null, tracks: number, rows = 5) {
  const up = base.y - area.y,
    down = area.y + area.height - base.y - base.height
  const above = up > down
  const height =
    // Reserve a separate search row without taking a song out of the requested viewport.
    panel === 'queue' ? (tracks ? 52 + 44 + 44 * Math.min(tracks, rows) : 176) : panel ? panelHeights[panel] : 0
  const extra = Math.max(0, Math.min(height, Math.max(up, down)))
  return { above, rect: { ...base, y: base.y - (above ? extra : 0), height: base.height + extra } }
}
export function collapsedBounds(window: Rect, edge: string, progress: number, peek = 10): Rect {
  const t = clamp(progress, 0, 1),
    fraction = t * t * (3 - 2 * t)
  const x = (edge === 'left' ? -1 : edge === 'right' ? 1 : 0) * Math.round((window.width - peek) * fraction)
  const y =
    (edge === 'top' ? -1 : edge === 'bottom' ? 1 : 0) * Math.round((window.height - peek) * fraction)
  return { ...window, x: window.x + x, y: window.y + y }
}
// Auto-hide polls the cursor in DIP, including when most of the strip is
// outside the work area. Test the visible rounded outline, not its bounding box.
export function miniContains(rect: Rect, cursor: Pick<Rect, 'x' | 'y'>) {
  const x = cursor.x - rect.x + 0.5, y = cursor.y - rect.y + 0.5
  if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return false
  const radius = Math.min(miniRadius, rect.width / 2, rect.height / 2)
  const dx = Math.max(0, radius - Math.min(x, rect.width - x))
  const dy = Math.max(0, radius - Math.min(y, rect.height - y))
  return dx * dx + dy * dy <= radius * radius
}

export function intersects(rect: Rect, other: Rect) {
  return (
    rect.x < other.x + other.width &&
    rect.x + rect.width > other.x &&
    rect.y < other.y + other.height &&
    rect.y + rect.height > other.y
  )
}
