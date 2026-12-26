import type { Prefs } from '../shared/model'
import type { Rect } from './layout'

export type DeskAction =
  | { type: 'ink'; x: number; width: number }
  | { type: 'idle' | 'tools' | 'options' | 'end' }
  | { type: 'move' | 'left' | 'right' | 'drag'; x: number; y: number; horizontal?: boolean }

type JavaAnchor = { x: number; y: number; automatic: boolean; owner: boolean }
export type DeskPlacement = Rect & { area?: Rect; display?: number; javaAnchor?: JavaAnchor }

const ratio = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10000

// Java saves the fraction of free space, not a point on the full monitor.
// Use its legacy rectangle only to choose a display. AWT device IDs are not Electron display IDs.
export function javaDeskPlacement(input: unknown, legacy?: Rect): DeskPlacement | undefined {
  if (legacy?.x === -1 && legacy.y === -1) legacy = undefined
  if (!input || typeof input !== 'object') return legacy
  const { x, y, screen, width } = input as Record<string, unknown>
  if (!ratio(x) || !ratio(y) || (screen === '' && legacy)) return legacy
  const manual = typeof width === 'number' && Number.isInteger(width) && width > 0 && width <= 32768
  return {
    x: legacy?.x ?? 0,
    y: legacy?.y ?? 0,
    width: manual ? Math.max(420, width) : 420,
    height: 136,
    javaAnchor: { x, y, automatic: !manual, owner: !legacy }
  }
}
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
export const deskMinWidth = 320
export const deskTools = 56
// Toolbar, three segmented rows and the account shortcut. deskFrame still
// caps this allowance at the available space on the chosen side.
export const deskPanel = 244

// The stored rectangle is the reading area. Neither opening the toolbar nor
// flipping it below the lyrics should change the saved lyric position.
export function deskHeight(p: Pick<Prefs, 'deskSize' | 'deskMode' | 'deskTitle'>) {
  const size = p.deskSize
  const subtitle =
    p.deskMode === 'dual'
      ? Math.max(14, size * 0.53) * 2.7
      : p.deskMode === 'next'
        ? Math.max(14, size * 0.6) * 1.4
        : 0
  return Math.max(74, Math.ceil(34 + size * 1.5 + subtitle + (p.deskTitle ? Math.max(22, size * 0.52) : 0)))
}

function safe(area: Rect) {
  const x = Math.min(16, Math.floor(area.width / 8))
  const y = Math.min(16, Math.floor(area.height / 8))
  return { x: area.x + x, y: area.y + y, width: area.width - 2 * x, height: area.height - 2 * y }
}

export function constrainDesk(area: Rect, rect: Rect, snap = false) {
  const box = safe(area)
  const width = clamp(rect.width, Math.min(deskMinWidth, box.width), box.width)
  const height = Math.min(rect.height, box.height)
  const edge = (x: number, lo: number, hi: number) => {
    const gap = snap ? 12 : 0
    return x <= lo + gap ? lo : x >= hi - gap ? hi : Math.round(x)
  }
  return {
    x: edge(rect.x, box.x, box.x + box.width - width),
    y: edge(rect.y, box.y, box.y + box.height - height),
    width,
    height
  }
}

export function restoreDesk(area: Rect, height: number, saved?: DeskPlacement): Rect {
  const box = safe(area)
  if (
    !saved ||
    ![saved.x, saved.y, saved.width, saved.height].every(Number.isSafeInteger) ||
    saved.width <= 0 ||
    saved.height <= 0
  ) {
    const width = Math.min(box.width, Math.max(420, Math.min(1200, Math.round(area.width * 0.6))))
    return constrainDesk(area, {
      x: box.x + (box.width - width) / 2,
      y: box.y + box.height - height - 18,
      width,
      height
    })
  }
  const anchor = saved.javaAnchor
  if (anchor && ratio(anchor.x) && ratio(anchor.y)) {
    const w = anchor.automatic ? Math.max(420, Math.min(1200, Math.round(area.width * 0.6))) : saved.width
    const width = Math.min(box.width, w)
    return constrainDesk(area, {
      x: box.x + ((box.width - width) * anchor.x) / 10000,
      y: box.y + ((box.height - height) * anchor.y) / 10000,
      width,
      height
    })
  }
  const old = saved.area
  if (
    !old ||
    ![old.x, old.y, old.width, old.height].every(Number.isSafeInteger) ||
    old.width <= 0 ||
    old.height <= 0
  ) {
    // Older profiles saved a 136px native window with vertically centred text.
    return constrainDesk(area, { ...saved, height, y: saved.y + (saved.height - height) / 2 })
  }
  const prev = safe(old)
  const fraction = (v: number, n: number) => (n > 0 ? clamp(v / n, 0, 1) : 0.5)
  const x = box.x + (box.width - saved.width) * fraction(saved.x - prev.x, prev.width - saved.width)
  const y = box.y + (box.height - height) * fraction(saved.y - prev.y, prev.height - saved.height)
  return constrainDesk(area, { x, y, width: saved.width, height })
}

export function deskFrame(area: Rect, reading: Rect, expanded: boolean) {
  const above = reading.y - area.y
  const below = area.y + area.height - reading.y - reading.height
  const underneath = above < deskPanel && below > above
  const extra = Math.max(0, Math.min(expanded ? deskPanel : deskTools, underneath ? below : above))
  return {
    underneath,
    extra,
    frame: { ...reading, y: reading.y - (underneath ? 0 : extra), height: reading.height + extra }
  }
}

type DeskScreen = { bounds: Rect; workArea: Rect }

// Open only shared edges under the pointer. A union of all monitors would
// also open gaps and the exposed edges of staggered displays.
export function deskTravelArea(current: DeskScreen, screens: DeskScreen[], point: Pick<Rect, 'x' | 'y'>) {
  const { bounds: here, workArea: area } = current
  let x = area.x, y = area.y, right = x + area.width, bottom = y + area.height
  for (const { bounds: other, workArea: work } of screens) {
    if (work.width <= 0 || work.height <= 0) continue
    if (point.y >= other.y && point.y < other.y + other.height) {
      if (Math.abs(other.x + other.width - here.x) <= 1) x = Math.min(x, work.x)
      if (Math.abs(here.x + here.width - other.x) <= 1) right = Math.max(right, work.x + work.width)
    }
    if (point.x >= other.x && point.x < other.x + other.width) {
      if (Math.abs(other.y + other.height - here.y) <= 1) y = Math.min(y, work.y)
      if (Math.abs(here.y + here.height - other.y) <= 1) bottom = Math.max(bottom, work.y + work.height)
    }
  }
  return { x, y, width: right - x, height: bottom - y }
}

export function dragDesk(start: Rect, area: Rect, kind: 'left' | 'right' | 'move', dx: number, dy: number) {
  if (kind === 'move') return constrainDesk(area, { ...start, x: start.x + dx, y: start.y + dy }, true)
  const box = safe(area)
  const min = Math.min(deskMinWidth, box.width)
  const right = start.x + start.width
  if (kind === 'left') {
    const x = clamp(start.x + dx, box.x, right - min)
    return constrainDesk(area, { ...start, x, width: right - x })
  }
  return constrainDesk(area, { ...start, width: clamp(start.width + dx, min, box.x + box.width - start.x) })
}
