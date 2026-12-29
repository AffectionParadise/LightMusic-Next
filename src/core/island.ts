import { fitWindow, type Rect } from './layout'
import type { IslandMenuAnchor } from '../shared/island'

export const islandSize = { width: 348, height: 40 }
type Display = { bounds: Rect; workArea: Rect }

// 采用共享弹窗的 8 DIP 留白。即使在负坐标屏幕，菜单可见边缘也与触发控件相隔 6 DIP。
export function islandMenuBounds(
  area: Rect,
  source: Rect,
  rows: number,
  anchor?: IslandMenuAnchor,
  lyricsOpen = false
) {
  const width = Math.min(308, area.width)
  // 依次计入外边距、面板内边距和边框、移动控件、含间距的位置卡片及底部分隔线。
  const standard = 16 + 24 + 40 + (8 + 34 + 102 + 8) + 15 + rows * 40
  // 仅创建原生窗口时为展开控件留位，编辑时固定触发控件和所在窗口。
  const ideal = Math.min(standard, 560) + (lyricsOpen ? 180 : 0)
  const x = source.x + Math.min(source.width, anchor?.x ?? 28)
  const top = source.y + Math.min(source.height, anchor?.y ?? 0)
  const bottom = Math.min(source.y + source.height, top + (anchor?.height ?? 40))
  const before = top - area.y + 2
  const after = area.y + area.height - bottom + 2
  const above = after < ideal && before > after
  const height = Math.min(ideal, area.height, Math.max(240, above ? before : after))
  const left = x - (x - area.x >= width - 32 ? width - 32 : 32)
  const y = above ? top - height + 2 : bottom - 2
  return { bounds: fitWindow({ x: left, y, width, height }, area, [area], 1, 1)!, above }
}

// 仅按要求停靠，不假定任务栏高 48 像素或主屏原点为 (0, 0)。
export function taskbarRoom({ bounds, workArea }: Display) {
  return bounds.y + bounds.height - workArea.y - workArea.height
}
export function islandBounds(display: Display, dock: boolean, x?: number, autoHideHeight = 0): Rect {
  const area = display.workArea
  const width = Math.min(islandSize.width, area.width),
    height = islandSize.height
  const room = taskbarRoom(display)
  // 自动隐藏任务栏展开时工作区也可能几乎不收缩，两种状态均须留足完整高度。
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
