import { app, screen, type Display, type Rectangle } from 'electron'
import { islandBounds, islandSize, taskbarRoom } from '../../core/island'
import {
  adjacent,
  cardSize,
  detached,
  locate,
  matchDisplay,
  overlap,
  preset,
  presetIndex,
  preview,
  project,
  safeArea,
  validArea,
  type Edges,
  type Orientation,
  type Place,
  type Side,
  type Surface
} from '../../core/islandPlacement'
import type { IslandMove, IslandSetting } from '../../shared/island'
import type { IslandMemory } from './islandMemory'
import { matchingDisplay, windowDisplays } from './windowRecovery'

type Move = {
  target: Surface
  id: number
  keyboard: boolean
  active: boolean
  threshold: number
  start: Rectangle
  pointer: { x: number; y: number }
  origin: Display
  x: number
  y: number
  edges: Edges
  side?: Side
  leaving: boolean
  display: Display
  bounds: Rectangle
  dock: boolean
}
type Result = { strip: Rectangle; card?: Rectangle; docked: boolean }
const windows = process.platform === 'win32'
const backend = app.commandLine.getSwitchValue('ozone-platform')
const managed =
  process.platform === 'linux' &&
  (backend === 'wayland' || (!backend && process.env.XDG_SESSION_TYPE === 'wayland'))
export const islandDisplays = () => windowDisplays().filter((d) => validArea(d.workArea) && validArea(d.bounds))

export class IslandLayoutManager {
  private temporary?: Place
  private missing = new Set<Orientation | 'strip'>()
  private fallback?: Place
  private side?: Side
  private priority: Surface = 'strip'
  move?: Move
  notice = ''
  announcement = ''
  private announceTo?: Surface
  private keyId = 1_000_000_000
  private last?: Result
  constructor(
    readonly memory: IslandMemory,
    private readHome: () => Display,
    private reserve: (d: Display) => number
  ) {}
  get portrait() {
    return this.memory.value.orientation === 'portrait'
  }
  private get pin() {
    return this.memory.value.cards[this.memory.value.orientation]
  }
  // 拔插时播放器所在屏幕和主屏可能仍指向旧设备。条带与卡片只采用本轮枚举的坐标和缩放。
  private home(ds: Display[]) {
    const id = this.readHome().id
    return ds.find(d => d.id === id) ?? ds[0]
  }
  private stripPlace(ds: Display[]) {
    return this.temporary || this.fallback || this.memory.value.strip || preset(this.home(ds), 6)
  }
  private area(d: Display) {
    return safeArea(d, this.reserve(d))
  }
  private dockable(d: Display) {
    return windows && (taskbarRoom(d) >= islandSize.height || this.reserve(d) > 0)
  }
  private canCover(d: Display) {
    return !this.temporary && !this.fallback && !!this.memory.value.strip?.dock && this.dockable(d)
  }
  private get independent() {
    return !this.temporary && !this.missing.has(this.memory.value.orientation) && !!this.pin
  }
  private topology(ds: Display[]) {
    const m = this.memory
    const stored = { ...m.value.cards, strip: m.value.strip }
    let back = false
    for (const role of ['strip', 'wide', 'portrait'] as const) {
      const p = stored[role]
      if (!p) this.missing.delete(role)
      else if (!matchDisplay(ds, p)) this.missing.add(role)
      else if (this.missing.has(role)) back = true
    }
    if (!this.missing.has('strip')) this.fallback = undefined
    else if (!this.fallback || !matchDisplay(ds, this.fallback)) this.fallback = preset(this.home(ds), 6)
    if (this.temporary && !matchDisplay(ds, this.temporary)) this.temporary = preset(this.home(ds), 7)
    if (m.back !== back) {
      m.back = back
      m.sync()
    }
  }
  solve(expanded: boolean): Result | undefined {
    const ds = islandDisplays()
    if (!ds.length) return
    if (!this.move) this.topology(ds)
    const drag = this.move?.active ? this.move : undefined
    const place = this.stripPlace(ds)
    const d = drag?.target === 'strip' ? drag.display : matchDisplay(ds, place) || this.home(ds)
    const area = this.area(d)
    const docked = drag?.target === 'strip' ? drag.dock : this.canCover(d)
    let strip = drag?.target === 'strip' ? drag.bounds : project(place, area)
    if (docked) strip = islandBounds(d, true, strip.x, this.reserve(d))
    let card: Rectangle | undefined
    if (expanded) {
      const size = cardSize(this.portrait)
      const pin = this.independent && this.pin
      const other = pin && matchDisplay(ds, pin)
      if (drag?.target === 'card') card = drag.bounds
      else if (pin && other) card = project(pin, this.area(other), size)
      if (card && overlap(card, strip)) {
        const keep = (drag?.target || this.priority) === 'card'
        const offset = keep && !docked && adjacent(area, card, strip, undefined, strip)
        if (offset) strip = offset.bounds
        else card = adjacent(area, strip, card, undefined, card)?.bounds
      }
      if (!card) {
        const result = adjacent(area, strip, size, this.side)
        this.side = result?.side
        card = result?.bounds
      }
      if (card && (card.height < 176 || card.width < 282)) card = undefined
    }
    return (this.last = { strip, card, docked })
  }
  info(role: Surface, ds = islandDisplays()) {
    const m = this.memory
    const place = this.stripPlace(ds)
    const d = matchDisplay(ds, place) || this.home(ds)
    const primaryId = screen.getPrimaryDisplay().id
    const primary = ds.find(t => t.id === primaryId) ?? ds[0]
    const pin = role === 'card' && this.independent && this.pin
    const current = (pin && matchDisplay(ds, pin)) || d
    const move = this.move
    const edges = move?.edges
    return {
      ...m.status,
      managed,
      pinned: !!this.pin && !this.temporary,
      pendingDock: !!m.value.strip?.dock && !this.canCover(d) && !this.temporary,
      autoHide: windows && this.reserve(d) > 0,
      canDock: !managed && (this.dockable(d) || !!m.value.strip?.dock),
      displays: ds.map((t) => ({
        id: t.id,
        primary: t.id === primary.id,
        current: t.id === current.id
      })),
      preset: this.canCover(d) ? -1 : presetIndex(place),
      keyboard: move?.keyboard && move.target === role ? move.id : undefined,
      moving: move?.active ? move.id : undefined,
      preview: move?.active ? [edges?.x, edges?.y, move.leaving ? 'off' : ''].join('/') : undefined,
      notice: this.notice,
      announcement: role === this.announceTo ? this.announcement : undefined
    }
  }
  cancel() {
    if (this.move) this.side = this.move.side
    this.move = undefined
  }
  private forgetTemporary() {
    this.temporary = undefined
    this.memory.found = false
  }
  setting(action: IslandSetting, expanded = false) {
    this.cancel()
    this.notice = ''
    const m = this.memory
    if (action === 'find') {
      const ds = islandDisplays()
      if (!ds.length) return
      this.temporary = preset(this.home(ds), 7)
      m.found = true
      m.sync()
    } else if (action === 'keep' && this.temporary) {
      this.place('strip', this.temporary, false, false, expanded)
    } else if (action === 'revert' || action === 'return') {
      this.forgetTemporary()
      if (action === 'return') {
        this.missing.clear()
        this.fallback = undefined
      }
      m.sync()
    } else {
      if (action === 'reset' || action === 'undo') {
        this.forgetTemporary()
        this.missing.clear()
        this.fallback = undefined
        this.priority = 'strip'
        if (action === 'reset') this.notice = 'undo'
        this.side = undefined
      }
      m.setting(action)
    }
  }
  orient() {
    this.cancel()
    this.notice = ''
    this.side = undefined
    this.memory.commit({ ...this.memory.value, orientation: this.portrait ? 'wide' : 'portrait' })
  }
  private place(target: Surface, p: Place | undefined, dock = false, undo = false, follow = false) {
    const value = this.memory.value,
      orientation = value.orientation
    this.priority = target
    this.notice = target === 'card' && p ? 'independent' : undo ? 'undo' : ''
    if (target === 'strip' && p) {
      this.forgetTemporary()
      this.fallback = undefined
      this.missing.delete('strip')
      this.memory.commit(
        {
          ...value,
          strip: { ...p, dock },
          cards: follow ? { ...value.cards, [orientation]: undefined } : value.cards
        },
        undo
      )
    } else {
      this.missing.delete(orientation)
      this.memory.commit({ ...value, cards: { ...value.cards, [orientation]: p } })
    }
  }
  command(c: IslandMove, role: Surface, bounds: Rectangle) {
    if (this.memory.value.locked || managed) return
    const ds = islandDisplays()
    const d = matchingDisplay(bounds, ds)
    if (!d) return
    this.cancel()
    const p = this.stripPlace(ds)
    if (c.kind === 'preset')
      this.place('strip', preset(matchDisplay(ds, p) || this.home(ds), c.index), false, true)
    if (c.kind === 'follow' && this.pin && !this.temporary) this.place('card', undefined)
    if (c.kind === 'pin' && role === 'card' && !this.pin && !this.temporary)
      this.place('card', locate(d, this.area(d), bounds))
    if (c.kind === 'dock') {
      const on = !this.memory.value.strip?.dock || !!this.temporary || !!this.fallback
      if (on && !this.dockable(d)) return
      const current = project(p, this.area(d))
      const x =
        Math.abs(current.x - bounds.x) <= 1 ? p.x : locate(d, this.area(d), { ...current, x: bounds.x }).x
      this.place('strip', { ...p, x }, on)
    }
    if (c.kind === 'display') {
      const to = ds.find((t) => t.id === c.index)
      if (!to || to.id === d.id) return
      const card = role === 'card' && this.independent
      this.place(card ? 'card' : 'strip', {
        ...((card && this.pin) || p),
        displayId: to.id,
        workArea: to.workArea
      })
    }
  }
  begin(target: Surface, start: Rectangle, c?: Extract<IslandMove, { kind: 'start' }>) {
    if (
      this.move ||
      managed ||
      this.memory.value.locked ||
      (target === 'card' && this.temporary)
    )
      return
    const origin = matchingDisplay(start, islandDisplays())
    if (!origin) return
    const pointer = c ? { x: c.x, y: c.y } : { x: start.x + start.width / 2, y: start.y + start.height / 2 }
    this.notice = ''
    this.announcement = ''
    this.move = {
      side: this.side,
      target,
      id: c?.id ?? ++this.keyId,
      keyboard: !c,
      active: !c,
      threshold: c?.touch ? 9 : 5,
      start,
      pointer,
      origin,
      x: 0,
      y: 0,
      edges: {},
      leaving: false,
      display: origin,
      bounds: start,
      dock: target === 'strip' && !!this.last?.docked
    }
  }
  update(c: Extract<IslandMove, { kind: 'drag' | 'end' } | { kind: 'step' }>) {
    const m = this.move
    if (!m || m.id !== c.id || m.keyboard !== (c.kind === 'step')) return
    const ds = islandDisplays()
    if (!ds.length) {
      this.cancel()
      return
    }
    const dx = c.kind === 'step' ? m.x + c.x : c.x - m.pointer.x,
      dy = c.kind === 'step' ? m.y + c.y : c.y - m.pointer.y
    if (!m.active && Math.hypot(dx, dy) < m.threshold) return
    m.active = true
    const pointer = { x: Math.round(m.pointer.x + dx), y: Math.round(m.pointer.y + dy) }
    const id = screen.getDisplayNearestPoint(pointer).id
    const d = ds.find(s => s.id === id)
    if (!d) return this.cancel()
    if (d.id !== m.display.id) m.edges = {}
    const area = this.area(d)
    const size = m.target === 'strip' ? islandSize : cardSize(this.portrait)
    const raw = {
      x: Math.round(m.start.x + dx),
      y: Math.round(m.start.y + dy),
      width: Math.min(area.width, size.width),
      height: Math.min(area.height, size.height)
    }
    const dock = m.target === 'strip' && this.canCover(m.origin) && d.id === m.origin.id
    m.leaving = dock && detached(dy, m.leaving)
    m.dock = dock && !m.leaving
    m.edges = c.kind === 'step' || c.alt ? {} : preview(area, raw, m.edges)
    if (m.dock) m.edges.y = undefined
    // 过渡帧可跨屏幕接缝，仅对最终提交的结果做适配。
    m.bounds = m.dock
      ? islandBounds(d, true, raw.x, this.reserve(d))
      : m.keyboard
        ? project(locate(d, area, raw), area, size)
        : raw
    m.display = d
    m.x = m.keyboard ? m.bounds.x - m.start.x : dx
    m.y = m.keyboard && !m.dock ? m.bounds.y - m.start.y : dy
  }
  finish() {
    const m = this.move
    const ds = islandDisplays()
    if (!m?.active || !ds.some((d) => d.id === m.display.id)) return this.cancel()
    this.move = undefined
    const area = this.area(m.display),
      old = m.target === 'strip' ? this.stripPlace(ds) : this.pin
    const p = locate(m.display, area, m.bounds, m.edges, old || undefined)
    if (m.dock && old) p.y = old.y
    if (m.keyboard && !m.x && !m.y) return
    this.place(m.target, p, m.dock)
    const b = project(p, area, m.bounds)
    this.announceTo = m.target
    this.announcement = [
      ds.findIndex((d) => d.id === m.display.id) + 1,
      b.x,
      m.dock ? m.bounds.y : b.y
    ].join(',')
  }
}
