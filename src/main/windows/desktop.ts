import { backgroundTest } from './testWindow'
import { screen, type BrowserWindow } from 'electron'
import { resizeMotion } from './resize'
import { z } from 'zod'
import type { Prefs } from '../../shared/model'
import {
  constrainDesk,
  deskFrame,
  deskHeight,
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
  save: (rect: DeskPlacement) => void
) {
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
  const remember = () => save({ ...reading, area: display.workArea, display: display.id })
  const resize = resizeMotion(win, draw)
  let returning = false
  function apply(center = false) {
    const { frame } = deskFrame(display.workArea, reading, mode === 'options')
    returning =
      (center || (returning && resize.active())) &&
      !gesture &&
      prefs().deskReturnMotion &&
      !prefs().reduce &&
      win.isVisible()
    resize.to(
      frame,
      !gesture && !prefs().reduce && (returning || frame.width === win.getBounds().width),
      undefined,
      returning
    )
  }
  function draw(frame: typeof reading) {
    const { underneath } = deskFrame(display.workArea, reading, mode === 'options')
    const extra = Math.max(0, frame.height - reading.height)
    const current = win.getBounds()
    if (current.width !== frame.width) {
      clearTimeout(shrink)
      ink = undefined
    }
    if (
      current.x !== frame.x ||
      current.y !== frame.y ||
      current.width !== frame.width ||
      current.height !== frame.height
    ) {
      applying = true
      try {
        win.setBounds(frame)
      } finally {
        applying = false
      }
    }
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
    gesture = undefined
    let saved = center ? undefined : read()
    display = home()
    if (
      saved &&
      !saved.javaAnchor?.owner &&
      [saved.x, saved.y, saved.width, saved.height].every(Number.isSafeInteger) &&
      saved.width > 0 &&
      saved.height > 0
    ) {
      const match = screen.getAllDisplays().find((d) => saved!.display === d.id)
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
        } else display = near
      }
    }
    reading = restoreDesk(display.workArea, deskHeight(prefs()), saved)
    apply(center)
    remember()
  }
  function sync() {
    const p = prefs()
    if (p.lock) {
      mode = 'idle'
      gesture = undefined
    }
    win.setIgnoreMouseEvents(backgroundTest || p.lock)
    if (!backgroundTest && win.isAlwaysOnTop() !== p.deskTop) win.setAlwaysOnTop(p.deskTop)
    const height = deskHeight(p)
    if (height !== reading.height) {
      reading = constrainDesk(display.workArea, {
        ...reading,
        height,
        y: reading.y + reading.height - height
      })
      remember()
    }
    apply()
  }
  function handle(value: unknown) {
    const parsed = action.safeParse(value)
    if (!parsed.success) return
    const a = parsed.data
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
        gesture = { kind: a.type, x: a.x, y: a.y, start: reading, moving: false }
        return
      }
      if (!gesture) return
      const dx = a.x - gesture.x,
        dy = a.horizontal ? 0 : a.y - gesture.y
      if (!gesture.moving && Math.hypot(dx, dy) < 5) return
      gesture.moving = true
      if (gesture.kind === 'move')
        display = screen.getDisplayNearestPoint({ x: a.x, y: a.horizontal ? gesture.y : a.y })
      reading = dragDesk(gesture.start, display.workArea, gesture.kind, dx, dy)
    } else if (a.type === 'end') {
      if (gesture?.moving) remember()
      gesture = undefined
    } else mode = a.type
    apply()
  }
  win.once('closed', () => clearTimeout(shrink))
  win.on('hide', () => {
    if (win.isDestroyed()) return
    gesture = undefined
    mode = 'idle'
    apply()
  })
  win.on('resize', () => {
    if (applying || gesture || resize.active() || win.isDestroyed()) return
    const width = win.getBounds().width
    if (width !== reading.width) {
      reading = constrainDesk(display.workArea, { ...reading, width })
      remember()
      apply()
    }
  })
  restore()
  sync()
  return { restore, sync, handle }
}
