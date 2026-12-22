import { islandSize, taskbarRoom } from './island'
import type { Rect } from './layout'

type Edge = 'start' | 'end'
export type Axis = { edge: Edge } | { ratio: number }
export type Place = { displayId: number; workArea: Rect; x: Axis; y: Axis }
export type Orientation = 'wide' | 'portrait'
export type Placement = {
  locked: boolean
  orientation: Orientation
  strip?: Place & { dock: boolean }
  cards: Partial<Record<Orientation, Place>>
}
export type IslandPlacementV1 =
  { version: 1; remember: false } | ({ version: 1; remember: true } & Placement)
export type IslandDisplay = { id: number; workArea: Rect; bounds: Rect }
export type Surface = 'strip' | 'card'
export type Edges = { x?: Edge; y?: Edge }
type Size = Pick<Rect, 'width' | 'height'>
const limit = (n: number, max: number) => Math.min(Math.max(0, n), Math.max(0, max))
const record = (o: unknown): o is Record<string, unknown> =>
  !!o && typeof o === 'object' && !Array.isArray(o)
const integer = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n)
export function validArea(a: unknown): a is Rect {
  return (
    record(a) &&
    integer(a.x) &&
    integer(a.y) &&
    integer(a.width) &&
    integer(a.height) &&
    a.width > 0 &&
    a.height > 0 &&
    Math.max(Math.abs(a.x), Math.abs(a.y), a.width, a.height) < 1e6
  )
}
function axis(a: unknown): Axis | undefined {
  if (!record(a)) return
  if (a.edge === 'start' || a.edge === 'end') return { edge: a.edge }
  if (typeof a.ratio === 'number' && Number.isFinite(a.ratio)) return { ratio: limit(a.ratio, 1) }
}
function readPlace(p: unknown): Place | undefined {
  if (!record(p) || !integer(p.displayId) || !validArea(p.workArea)) return
  const x = axis(p.x),
    y = axis(p.y)
  const { x: left, y: top, width, height } = p.workArea
  if (x && y) return { displayId: p.displayId, workArea: { x: left, y: top, width, height }, x, y }
}
export function defaults(): Placement {
  return { locked: false, orientation: 'wide', cards: {} }
}
export function readPlacement(value: unknown): IslandPlacementV1 {
  if (!record(value) || value.version !== 1 || typeof value.remember !== 'boolean')
    return { version: 1, remember: true, ...defaults() }
  if (!value.remember) return { version: 1, remember: false }
  const strip = readPlace(value.strip)
  const cards = record(value.cards) ? value.cards : {}
  return {
    version: 1,
    remember: true,
    locked: value.locked === true,
    orientation: value.orientation === 'portrait' ? 'portrait' : 'wide',
    strip: strip && { ...strip, dock: record(value.strip) && value.strip.dock === true },
    cards: { wide: readPlace(cards.wide), portrait: readPlace(cards.portrait) }
  }
}
export function matchDisplay<T extends IslandDisplay>(displays: T[], p: Place) {
  const id = displays.find((d) => d.id === p.displayId)
  if (id) return id
  const a = p.workArea
  const exact = displays.filter(
    ({ workArea: b }) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  )
  return exact.length === 1 ? exact[0] : undefined
}
export function safeArea(d: IslandDisplay, autoHide: number) {
  return { ...d.workArea, height: Math.max(1, d.workArea.height - Math.max(0, autoHide - taskbarRoom(d))) }
}
export function preset(d: IslandDisplay, n: number): Place {
  const side = (v: number): Axis => (v === 1 ? { ratio: 0.5 } : { edge: v === 0 ? 'start' : 'end' })
  return { displayId: d.id, workArea: d.workArea, x: side(n % 3), y: side(Math.floor(n / 3)) }
}
export function presetIndex(p: Place) {
  const index = (a: Axis) => ('edge' in a ? (a.edge === 'start' ? 0 : 2) : a.ratio === 0.5 ? 1 : -1)
  const x = index(p.x),
    y = index(p.y)
  return x < 0 || y < 0 ? -1 : x + 3 * y
}
export function project(p: Place, area: Rect, size: Size = islandSize): Rect {
  function offset(a: Axis, span: number) {
    return Math.round(limit('ratio' in a ? span * a.ratio : a.edge === 'start' ? 12 : span - 12, span))
  }
  return {
    x: area.x + offset(p.x, area.width - size.width),
    y: area.y + offset(p.y, area.height - size.height),
    width: Math.min(size.width, area.width),
    height: Math.min(size.height, area.height)
  }
}
export function locate(d: IslandDisplay, area: Rect, b: Rect, snap: Edges = {}, old?: Place): Place {
  const at = (offset: number, travel: number, edge?: Edge, prev?: Axis): Axis =>
    travel <= 0 ? (prev ?? { ratio: 0.5 }) : edge ? { edge } : { ratio: limit(offset / travel, 1) }
  return {
    displayId: d.id,
    workArea: d.workArea,
    x: at(b.x - area.x, area.width - b.width, snap.x, old?.x),
    y: at(b.y - area.y, area.height - b.height, snap.y, old?.y)
  }
}
export function preview(area: Rect, b: Rect, prior: Edges = {}): Edges {
  const near = (v: number, span: number, e?: Edge) => {
    if (span <= 0) return
    const side: Edge = v <= span / 2 ? 'start' : 'end'
    if (Math.min(v, span - v) <= (e === side ? 30 : 20)) return side
  }
  return {
    x: near(b.x - area.x, area.width - b.width, prior.x),
    y: near(b.y - area.y, area.height - b.height, prior.y)
  }
}
export const detached = (dy: number, was: boolean) => (was ? dy < -8 : dy <= -16)
export const cardSize = (portrait: boolean) =>
  portrait ? { width: 332, height: 532 } : { width: 636, height: 242 }
export const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
export type Side = 'above' | 'below' | 'left' | 'right'
export function adjacent(area: Rect, anchor: Rect, size: Size, previous?: Side, nearest?: Rect) {
  const width = Math.min(area.width, size.width)
  const right = area.x + area.width,
    bottom = area.y + area.height
  const room = {
    above: anchor.y - area.y - 10,
    below: bottom - anchor.y - anchor.height - 10,
    left: anchor.x - area.x - 10,
    right: right - anchor.x - anchor.width - 10
  }
  const candidates: { side: Side; bounds: Rect }[] = []
  for (const side of ['above', 'below', 'left', 'right'] as const) {
    const vertical = side === 'above' || side === 'below'
    if (!vertical && room[side] < width) continue
    const height = Math.min(area.height, size.height, vertical ? room[side] : Infinity)
    if (height <= 0 || (nearest && height < nearest.height)) continue
    const x =
      side === 'left'
        ? anchor.x - 10 - width
        : side === 'right'
          ? anchor.x + anchor.width + 10
          : (nearest || anchor).x
    const y =
      side === 'above'
        ? anchor.y - 10 - height
        : side === 'below'
          ? anchor.y + anchor.height + 10
          : (nearest || anchor).y
    candidates.push({
      side,
      bounds: {
        x: area.x + limit(x - area.x, area.width - width),
        y: area.y + limit(y - area.y, area.height - height),
        width,
        height
      }
    })
  }
  const score = ({ bounds: b, side }: (typeof candidates)[number]) =>
    nearest
      ? Math.hypot(b.x - nearest.x, b.y - nearest.y)
      : (size.height - b.height) * 10 + (side === previous ? -1 : 0)
  return candidates.sort((a, b) => score(a) - score(b))[0] as (typeof candidates)[number] | undefined
}
