import { fitWindow, type Rect } from './layout'
import type { IslandMenuAnchor } from '../shared/island'

export const islandSize = { width: 348, height: 40 }
type Display = { bounds: Rect; workArea: Rect }

// Match the shared popup's 8 DIP gutter. Keep the visible edge of the menu
// six DIP from the invoking control, including on negative-origin displays.
export function islandMenuBounds(area: Rect, source: Rect, rows: number, anchor?: IslandMenuAnchor) {
  const width = Math.min(308, area.width)
  // Outer gutters, panel padding + border, moves, position card with gaps, footer divider.
  const ideal = 16 + 24 + 40 + (8 + 34 + 102 + 8) + 15 + rows * 40
  const x = source.x + Math.min(source.width, anchor?.x ?? 28)
  const top = source.y + Math.min(source.height, anchor?.y ?? 0)
  const bottom = Math.min(source.y + source.height, top + (anchor?.height ?? 40))
  const before = top - area.y + 2
  const after = area.y + area.height - bottom + 2
  const above = after < Math.min(ideal, 560) && before > after
  const height = Math.min(ideal, 560, area.height, Math.max(240, above ? before : after))
  const left = x - (x - area.x >= width - 32 ? width - 32 : 32)
  const y = above ? top - height + 2 : bottom - 2
  return { bounds: fitWindow({ x: left, y, width, height }, area, [area], 1, 1)!, above }
}

// Dock only on request. Never assume a 48 px taskbar or a primary display at (0, 0).
export function taskbarRoom({ bounds, workArea }: Display) {
  return bounds.y + bounds.height - workArea.y - workArea.height
}
export function islandBounds(display: Display, dock: boolean, x?: number, autoHideHeight = 0): Rect {
  const area = display.workArea
  const width = Math.min(islandSize.width, area.width),
    height = islandSize.height
  const room = taskbarRoom(display)
  // An auto-hidden taskbar keeps little or no work-area inset, even while
  // revealed. Leave room for its full height in both states.
  const bottom = area.y + area.height - Math.max(0, autoHideHeight - room)
  return {
    width,
    height,
    x: Math.max(area.x, Math.min(x ?? area.x + 12, area.x + area.width - width)),
    y: Math.max(
      area.y,
      bottom +
        (dock && !autoHideHeight && room >= height
          ? Math.floor((room - height) / 2)
          : -height - (dock && autoHideHeight ? 4 : 12))
    )
  }
}

export function cardBounds(area: Rect, anchor: Rect, portrait: boolean) {
  const above = anchor.y - area.y - 10
  const below = area.y + area.height - anchor.y - anchor.height - 10
  const size = portrait ? { width: 332, height: 532 } : { width: 636, height: 242 }
  const height = Math.min(size.height, Math.max(above, below, portrait ? 365 : 214))
  const y = above >= height || above >= below ? anchor.y - height - 10 : anchor.y + anchor.height + 10
  return fitWindow({ x: anchor.x, y, width: size.width, height }, area, [area], 1, 1)!
}
