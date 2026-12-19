import type { Rect } from './layout'
export const miniEdges = ['free', 'top', 'bottom', 'left', 'right'] as const
export const miniWidths = [340, 400, 460, 540, 640]
export const miniLimits = {
  miniWidth: [340, 640],
  miniPosition: [0, 1000],
  miniHideDelay: [200, 3000],
  miniPeekSize: [6, 24],
  miniLyricSize: [11, 18],
  miniVolumeStep: [0, 10],
  miniQueueRows: [3, 8]
} satisfies Record<string, [number, number]>
export type MiniEdge = (typeof miniEdges)[number]
export type MiniAnchor = { miniEdge: string; miniPosition: number; miniWidth: number }
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
export function miniWheelVolume(volume: number, deltaY: number, step: number) {
  if (!step || !deltaY) return undefined
  return clamp(Math.round(100 * volume - Math.sign(deltaY) * step) / 100, 0, 1)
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
export const miniPanels = ['queue', 'playback', 'window', 'lyrics', 'tools'] as const
export type MiniPanel = (typeof miniPanels)[number]
export type MiniLayout = { panel: MiniPanel | null; above: boolean; panelHeight: number }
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
    panel === 'queue' ? (tracks ? 52 + 44 * Math.min(tracks, rows) : 176) : panel ? panelHeights[panel] : 0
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
export function intersects(rect: Rect, other: Rect) {
  return (
    rect.x < other.x + other.width &&
    rect.x + rect.width > other.x &&
    rect.y < other.y + other.height &&
    rect.y + rect.height > other.y
  )
}
