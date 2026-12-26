import { backgroundTest, present } from './testWindow'
import { followPlayerDesktop } from './virtualDesktop'
import { setFloatingPin, watchFloatingLayer } from './floatingLayers'
import { desktopPaused, watchWindowDisplays } from './windowRecovery'
import { screen, type BrowserWindow } from 'electron'
import { resizeMotion } from './resize'
import { z } from 'zod'
import type { Prefs } from '../../shared/model'
import {
  constrainDesk,
  deskFrame,
  deskHeight,
  deskMinWidth,
  deskTravelArea,
  dragDesk,
  restoreDesk,
  type DeskPlacement
} from '../../core/desktop'

const point = z.number().finite().min(-100000).max(100000).transform(Math.round)
const action = z.union([
  z.object({
    type: z.literal('ink'),
    x: z.number().int().nonnegative().max(100000),
    width: z.number().int().positive().max(100000)
  }),
  z.object({ type: z.enum(['idle', 'tools', 'options', 'end']) }),
  z.object({
    type: z.enum(['move', 'left', 'right', 'drag']),
    x: point,
    y: point,
    horizontal: z.boolean().optional()
  })
])

export function desktopWindow(
  win: BrowserWindow,
  owner: () => BrowserWindow | undefined,
  prefs: () => Prefs,
  read: () => DeskPlacement | undefined,
  save: (rect: DeskPlacement) => void,
  active: () => boolean
) {
  followPlayerDesktop(win)
  watchFloatingLayer(win, () => active() && prefs().deskTop)
  const home = () =>
    screen.getDisplayMatching(owner()?.getNormalBounds() ?? screen.getPrimaryDisplay().workArea)
  let display = home()
  let reading = restoreDesk(display.workArea, deskHeight(prefs()))
  let mode: 'idle' | 'tools' | 'options' = 'idle'
  let gesture:
    | { kind: 'left' | 'right' | 'move'; x: number; y: number; start: typeof reading; moving: boolean }
    | undefined
  let ink: { x: number; width: number } | undefined
  let shrink: ReturnType<typeof setTimeout> | undefined
  let side: boolean | undefined
  let applying = false
  let measured = win.getBounds()
  let drawn: typeof reading | undefined
  const same = (a: typeof reading, b: typeof reading) =>
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  let travel: typeof reading | undefined
  const remember = () => save({ ...reading, area: display.workArea, display: display.id })
  const resize = resizeMotion(win, draw)
  let returning = false
  function apply(center = false) {
    if (desktopPaused()) return
    const { frame } = deskFrame(travel ?? display.workArea, reading, mode === 'options')
    // An ink update must not animate from the rounded native frame back
    // to an unchanged logical frame. That shifts the clip during a duet.
    if (!resize.active() && drawn && same(drawn, frame) && same(measured, win.getBounds())) {
      shape(frame)
      return
    }
    returning =
      (center || (returning && resize.active())) &&
      !gesture &&
      prefs().deskReturnMotion &&
      !prefs().reduce &&
      win.isVisible()
    resize.to(
      frame,
      // A toolbar resize may animate despite native rounding. An explicit
      // recenter must still respect the user's travel preference.
      !gesture && !prefs().reduce && (returning || (!center && Math.abs(frame.width - win.getBounds().width) <= 2)),
      undefined,
      returning
    )
  }
  function draw(frame: typeof reading) {
    const current = win.getBounds()
    if ((drawn ?? current).width !== frame.width) {
      clearTimeout(shrink)
      ink = undefined
    }
    if (!same(current, frame)) {
      applying = true
      try {
        win.setBounds(frame)
        measured = win.getBounds()
      } finally {
        applying = false
      }
    } else measured = current
    drawn = frame
    shape(frame)
  }
  function shape(frame: typeof reading) {
    const { underneath } = deskFrame(travel ?? display.workArea, reading, mode === 'options')
    const extra = Math.max(0, frame.height - reading.height)
    if (side !== underneath) {
      side = underneath
      win.webContents.send('desk-side', underneath)
    }
    // Transparent margins of a frameless window otherwise intercept clicks
    // intended for the application below. Keep a bridge across the hover gap.
    if (process.platform === 'win32' || process.platform === 'linux') {
      const region = mode === 'idle' ? ink : undefined
      const width = Math.min(frame.width, region?.width ?? frame.width)
      const x = Math.min(frame.width - width, region?.x ?? 0)
      const hit = [{ x, y: underneath ? 0 : extra, width, height: reading.height }]
      if ((mode !== 'idle' || prefs().lock) && extra > 0) {
        const width = Math.min(430, frame.width)
        hit.push({
          x: Math.floor((frame.width - width) / 2),
          y: underneath ? reading.height : 0,
          width,
          height: extra
        })
      }
      win.setShape(hit)
    }
  }
  function restore(center = false) {
    const screens = screen.getAllDisplays().filter(d => d.workArea.width > 0 && d.workArea.height > 0)
    if (!screens.length) return
    gesture = undefined
    travel = undefined
    let saved = center ? undefined : read()
    const preferred = home()
    display = screens.find(d => d.id === preferred.id) ?? screens[0]
    if (
      saved &&
      !saved.javaAnchor?.owner &&
      [saved.x, saved.y, saved.width, saved.height].every(Number.isSafeInteger) &&
      saved.width > 0 &&
      saved.height > 0
    ) {
      const match = screens.find((d) => saved!.display === d.id)
      if (match) display = match
      else if (saved.display !== undefined) saved = undefined
      else {
        const near = screen.getDisplayMatching(saved)
        const { x, y, width, height } = near.workArea
        if (
          saved.x >= x + width ||
          saved.y >= y + height ||
          saved.x + saved.width <= x ||
          saved.y + saved.height <= y
        ) {
          if (!saved.javaAnchor) saved = undefined
        } else if (width > 0 && height > 0) display = near
      }
    }
    reading = restoreDesk(display.workArea, deskHeight(prefs()), saved)
    apply(center)
    // Temporary fallback screens must not replace the user's monitor or width.
    if (center || read()?.display === undefined) remember()
  }
  function hold() {
    if (!desktopPaused() || win.isDestroyed()) return
    clearTimeout(shrink)
    gesture = travel = undefined
    returning = false
    resize.stop()
  }
  function displaysChanged() {
    const same = screen.getAllDisplays().find(d => d.id === display.id)
    if (gesture && same && same.scaleFactor === display.scaleFactor &&
      same.workArea.x === display.workArea.x && same.workArea.y === display.workArea.y &&
      same.workArea.width === display.workArea.width && same.workArea.height === display.workArea.height) return
    restore()
  }
  function sync() {
    const p = prefs()
    if (p.lock) {
      mode = 'idle'
      if (gesture) restore()
    }
    win.setIgnoreMouseEvents(backgroundTest || p.lock)
    setFloatingPin(win, p.deskTop)
    const height = deskHeight(p)
    if (height !== reading.height) {
      reading = constrainDesk(display.workArea, {
        ...reading,
        height,
        y: reading.y + reading.height - height
      })
      if (read()?.display === display.id) remember()
    }
    apply()
  }
  function handle(value: unknown) {
    const parsed = action.safeParse(value)
    if (!parsed.success) return
    const a = parsed.data
    if (desktopPaused()) {
      if (a.type === 'ink') ink = a
      return
    }
    if (a.type === 'ink') {
      clearTimeout(shrink)
      const clip = () => {
        ink = a
        if (mode === 'idle' && !win.isDestroyed()) apply()
      }
      // A duet can change sides without changing width. Reveal the incoming
      // line immediately and keep the outgoing one until the backing settles.
      if (ink && !prefs().reduce && (a.x > ink.x || a.x + a.width < ink.x + ink.width)) {
        const x = Math.min(ink.x, a.x)
        ink = { x, width: Math.max(ink.x + ink.width, a.x + a.width) - x }
        if (mode === 'idle') apply()
        shrink = setTimeout(clip, 280)
      } else clip()
      return
    }
    if (a.type === 'idle') side = undefined
    if (prefs().lock) {
      if (a.type === 'idle') apply()
      return
    }
    if ('x' in a) {
      if (a.type !== 'drag') {
        recovery.cancel()
        if (returning && resize.active()) {
          resize.stop()
          returning = false
          const frame = win.getBounds()
          display = screen.getDisplayMatching(frame)
          reading = constrainDesk(display.workArea, {
            ...reading,
            x: frame.x,
            width: frame.width,
            y: frame.y + (side ? 0 : frame.height - reading.height)
          })
          remember()
        }
        if (gesture) restore()
        gesture = { kind: a.type, x: a.x, y: a.y, start: reading, moving: false }
        return
      }
      if (!gesture) return
      const dx = a.x - gesture.x,
        dy = a.horizontal ? 0 : a.y - gesture.y
      if (!gesture.moving && Math.hypot(dx, dy) < 5) return
      gesture.moving = true
      if (gesture.kind === 'move') {
        const pointer = { x: a.x, y: a.horizontal ? gesture.y : a.y }
        const next = screen.getDisplayNearestPoint(pointer)
        if (next.workArea.width <= 0 || next.workArea.height <= 0) return
        display = next
        travel = deskTravelArea(display, screen.getAllDisplays(), pointer)
      }
      reading = dragDesk(gesture.start, travel ?? display.workArea, gesture.kind, dx, dy)
    } else if (a.type === 'end') {
      const moved = gesture?.moving
      const travelTarget = gesture?.kind === 'move'
      gesture = undefined
      travel = undefined
      if (moved) {
        const target = travelTarget ? constrainDesk(display.workArea, reading, true) : reading
        const settle = target.x !== reading.x || target.y !== reading.y
        reading = target
        remember()
        return apply(settle)
      }
    } else mode = a.type
    apply()
  }
  const recovery = watchWindowDisplays(win, hold, () => {
    displaysChanged()
    if (!active()) return
    sync()
    if (!win.isVisible()) present(win, 'inactive')
    win.webContents.invalidate()
  })
  win.once('closed', () => clearTimeout(shrink))
  win.on('hide', () => {
    if (win.isDestroyed()) return
    mode = 'idle'
    if (gesture) restore()
    else apply()
  })
  win.on('resize', () => {
    if (applying || gesture || resize.active() || win.isDestroyed() || recovery.busy()) return
    // Ignore delayed native echoes. At 175% a request for the minimum
    // width can report 321 DIP, then grow again when the frame is applied.
    if (win.getBounds().width === measured.width) return
    const [clientWidth] = win.getContentSize()
    const width = clientWidth <= deskMinWidth + 2 ? deskMinWidth : clientWidth
    if (Math.abs(width - reading.width) > 2) {
      reading = constrainDesk(display.workArea, { ...reading, width })
      remember()
      apply()
    }
  })
  restore()
  sync()
  return { restore, sync, handle }
}
