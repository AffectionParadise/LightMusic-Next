import { fitWindow, type Rect } from './layout'

export const islandSize = { width: 348, height: 40 }
type Display = { bounds: Rect; workArea: Rect }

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
