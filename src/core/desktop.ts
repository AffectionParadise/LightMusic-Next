export type { DeskAction } from '../shared/windowOptions'
import type { Prefs } from '../shared/model'
import type { Rect } from './layout'

// 原生窗口回缩需要等待退场动画完成，与指针提示延迟无关。
export const deskToolbarTimings = {
  standard: { enter: 100, leave: 340 },
  deliberate: { enter: 300, leave: 340 },
  easy: { enter: 100, leave: 1000 }
} satisfies Record<Prefs['deskToolbarResponse'], { enter: number; leave: number }>

type JavaAnchor = { x: number; y: number; automatic: boolean; owner: boolean }
export type DeskPlacement = Rect & { area?: Rect; display?: number; javaAnchor?: JavaAnchor }

const ratio = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10000

// Java 保存剩余空间占比，旧矩形仅用于选屏。AWT 设备标识与 Electron 显示器标识不同。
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
// 三行显示选项共 118 像素，另留 10 像素给阴影和缩放取整。透明区域也会拦截桌面点击。
export const deskPanel = deskTools + 128

// 支持异形窗口的平台固定画布，只改变命中区域，避免打开菜单时原生窗口和渲染帧先后移动。
export function deskReserve(platform: string, expanded = false) {
  return expanded || platform === 'win32' || platform === 'linux' ? deskPanel : deskTools
}

export function deskShape(frame: Rect, readingHeight: number, underneath: boolean, tools: number,
  ink?: Pick<Rect, 'width' | 'x'>) {
  const extra = Math.max(0, frame.height - readingHeight)
  const width = Math.min(frame.width, ink?.width ?? frame.width)
  const x = Math.min(frame.width - width, ink?.x ?? 0)
  const hit = [{ x, y: underneath ? 0 : extra, width, height: readingHeight }]
  const height = Math.min(extra, tools)
  if (height > 0) {
    const width = Math.min(430, frame.width)
    hit.push({ x: Math.floor((frame.width - width) / 2), y: underneath ? readingHeight : extra - height, width, height })
  }
  return hit
}

// 单位为当前行的字号。开启假名时整首歌预留同样的抬升空间，逐句变化不调整原生窗口。
export const deskRubyRow = 2

// 存储矩形代表阅读区，打开工具栏或翻到歌词下方均不得改变已保存的歌词位置。
export function deskHeight(p: Pick<Prefs, 'deskSize' | 'deskMode' | 'deskTitle' | 'furigana'>) {
  const size = p.deskSize
  const primary = size * (p.furigana ? deskRubyRow : 1.5)
  const subtitle =
    p.deskMode === 'dual'
      ? Math.max(14, size * 0.53) * 2.7
      : p.deskMode === 'next'
        ? Math.max(14, size * 0.6) * (p.furigana ? deskRubyRow : 1.4)
        : 0
  return Math.max(74, Math.ceil(34 + primary + subtitle + (p.deskTitle ? Math.max(22, size * 0.52) : 0)))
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
    // 旧配置保存高 136 像素且文字垂直居中的原生窗口。
    return constrainDesk(area, { ...saved, height, y: saved.y + (saved.height - height) / 2 })
  }
  const prev = safe(old)
  const fraction = (v: number, n: number) => (n > 0 ? clamp(v / n, 0, 1) : 0.5)
  const x = box.x + (box.width - saved.width) * fraction(saved.x - prev.x, prev.width - saved.width)
  const y = box.y + (box.height - height) * fraction(saved.y - prev.y, prev.height - saved.height)
  return constrainDesk(area, { x, y, width: saved.width, height })
}

export function deskFrame(area: Rect, reading: Rect, expanded: boolean, platform = '') {
  const above = reading.y - area.y
  const below = area.y + area.height - reading.y - reading.height
  const underneath = above < deskPanel && below > above
  const extra = Math.max(0, Math.min(deskReserve(platform, expanded), underneath ? below : above))
  return {
    underneath,
    extra,
    frame: { ...reading, y: reading.y - (underneath ? 0 : extra), height: reading.height + extra }
  }
}

type DeskScreen = { bounds: Rect; workArea: Rect; scaleFactor?: number }
type DeskPoint = Pick<Rect, 'x' | 'y'>

// 仅开放指针所在的共用边缘，所有屏幕取并集会误开空隙和错位屏幕的外露边缘。
export function deskTravelArea(current: DeskScreen, screens: DeskScreen[], pointer: DeskPoint,
  toPixels?: (point: DeskPoint) => DeskPoint) {
  const area = current.workArea
  // 混合缩放时，共边的位置和覆盖范围都要在同一坐标系比较。屏幕原点单独转换，
  // 只对本屏尺寸应用倍率。最终仍按 Electron 的逻辑工作区约束窗口。
  const edges = ({ bounds, scaleFactor }: DeskScreen) => {
    const { x, y } = toPixels ? toPixels({ x: bounds.x, y: bounds.y }) : bounds
    const scale = toPixels ? scaleFactor ?? 1 : 1
    return { x, y, right: x + Math.round(bounds.width * scale), bottom: y + Math.round(bounds.height * scale) }
  }
  const here = edges(current)
  const point = toPixels ? toPixels(pointer) : pointer
  let x = area.x, y = area.y, right = x + area.width, bottom = y + area.height
  for (const screen of screens) {
    const work = screen.workArea
    if (work.width <= 0 || work.height <= 0 || screen.bounds === current.bounds) continue
    const other = edges(screen)
    if (point.y >= other.y && point.y < other.bottom) {
      if (Math.abs(other.right - here.x) <= 1) x = Math.min(x, work.x)
      if (Math.abs(here.right - other.x) <= 1) right = Math.max(right, work.x + work.width)
    }
    if (point.x >= other.x && point.x < other.right) {
      if (Math.abs(other.bottom - here.y) <= 1) y = Math.min(y, work.y)
      if (Math.abs(here.bottom - other.y) <= 1) bottom = Math.max(bottom, work.y + work.height)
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
