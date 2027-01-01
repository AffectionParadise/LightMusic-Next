import { backgroundTest, present } from './testWindow'
import { followPlayerDesktop } from './virtualDesktop'
import { setFloatingPin, watchFloatingLayer } from './floatingLayers'
import { desktopPaused, displaySnapshot, matchingDisplay, watchWindowDisplays, windowDisplays } from './windowRecovery'
import { screen, type BrowserWindow, type Display } from 'electron'
import { resizeMotion } from './resize'
import { crossWindowSeam, desktopTravelArea } from './windowSeam'
import { z } from 'zod'
import type { Prefs } from '../../shared/model'
import {
  constrainDesk,
  deskFrame,
  deskHeight,
  deskMinWidth,
  deskPanel,
  deskShape,
  deskTools,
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
  let display: Display | undefined
  let reading = win.getBounds()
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
  const remember = () => {
    if (display && !desktopPaused()) save({ ...reading, area: display.workArea, display: display.id })
  }
  const resize = resizeMotion(win, draw)
  let returning = false
  function apply(center = false) {
    if (desktopPaused() || !display) return
    const { frame } = deskFrame(travel ?? display.workArea, reading, mode === 'options', process.platform)
    // 文字绘制更新不能从舍入后的原生边框动画回未变的逻辑边框，否则对唱时裁剪区会移动。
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
      // 原生舍入时工具栏尺寸仍可过渡，明确重新居中也要遵守用户的移动偏好。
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
        const across = gesture?.kind === 'move' && display && travel && !same(travel, display.workArea) &&
          crossWindowSeam(win, frame, display)
        if (win.isDestroyed()) return
        if (!across) win.setBounds(frame)
        if (win.isDestroyed()) return
        measured = win.getBounds()
      } finally {
        applying = false
      }
    } else measured = current
    drawn = frame
    shape(frame)
  }
  function shape(frame: typeof reading) {
    if (!display) return
    const { underneath } = deskFrame(travel ?? display.workArea, reading, mode === 'options')
    if (side !== underneath) {
      side = underneath
      win.webContents.send('desk-side', underneath)
    }
    // 无边框窗口的透明边距会拦截下层应用的点击，悬停间隙仍需保留连接区。
    if (process.platform === 'win32' || process.platform === 'linux') {
      const tools = mode === 'options' ? deskPanel : mode === 'tools' || prefs().lock ? deskTools : 0
      win.setShape(deskShape(frame, reading.height, underneath, tools, mode === 'idle' ? ink : undefined))
    }
  }
  function restore(center = false) {
    if (desktopPaused()) return
    const snapshot = displaySnapshot()
    if (!snapshot) return recovery.changed()
    const { displays: screens, primary } = snapshot
    gesture = undefined
    travel = undefined
    let saved = center ? undefined : read()
    const player = owner()
    display = player && !player.isDestroyed() ? matchingDisplay(player.getNormalBounds(), screens) ?? primary : primary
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
        const near = matchingDisplay(saved, screens) ?? primary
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
    // 临时备用屏幕不得覆盖用户指定的显示器或宽度。
    if (center || read()?.display === undefined) remember()
  }
  let rechecking = false
  function hold() {
    rechecking = false
    if (win.isDestroyed()) return
    clearTimeout(shrink)
    // 无关屏幕变化不打断拖动。当前屏幕失效时，迟到的指针释放不得保存过渡位置。
    if (desktopPaused() || !sameMonitor()) gesture = travel = undefined
    returning = false
    resize.stop()
  }
  function sameMonitor() {
    const current = display
    return current && windowDisplays().some(d => d.id === current.id && d.scaleFactor === current.scaleFactor &&
      same(d.workArea, current.workArea))
  }
  function displaysChanged() {
    if (!gesture || !sameMonitor()) restore()
  }
  function sync() {
    const p = prefs()
    if (p.lock) {
      mode = 'idle'
      if (gesture) restore()
    }
    win.setIgnoreMouseEvents(backgroundTest || p.lock)
    setFloatingPin(win, p.deskTop)
    if (!display || desktopPaused()) return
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
    if (!display || desktopPaused()) {
      if (a.type === 'ink') ink = a
      // 锁屏期间退场动画仍可能结束。跟随渲染端收起原生命中区，外观等恢复后再更新。
      if (a.type === 'idle' || a.type === 'tools' || a.type === 'options') mode = prefs().lock ? 'idle' : a.type
      return
    }
    if (a.type === 'ink') {
      clearTimeout(shrink)
      const clip = () => {
        ink = a
        if (mode === 'idle' && !win.isDestroyed()) apply()
      }
      // 对唱可能宽度不变而交换两侧。立即展示新行，保留旧行直到和声稳定。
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
        if (!sameMonitor()) return recovery.changed()
        recovery.cancel()
        if (returning && resize.active()) {
          resize.stop()
          returning = false
          const frame = win.getBounds()
          display = matchingDisplay(frame)
          if (!display) return recovery.changed()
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
        const screens = windowDisplays()
        const id = screens.length ? screen.getDisplayNearestPoint(pointer).id : undefined
        const next = screens.find(d => d.id === id)
        if (!next) {
          gesture = travel = undefined
          return recovery.changed()
        }
        display = next
        travel = desktopTravelArea(display, screens, pointer)
      }
      reading = dragDesk(gesture.start, travel ?? display.workArea, gesture.kind, dx, dy)
    } else if (a.type === 'end') {
      const moved = gesture?.moving
      const travelTarget = gesture?.kind === 'move'
      gesture = undefined
      travel = undefined
      if (moved) {
        if (!sameMonitor()) return recovery.changed()
        const target = travelTarget ? constrainDesk(display.workArea, reading, true) : reading
        const settle = target.x !== reading.x || target.y !== reading.y
        reading = target
        remember()
        return apply(settle)
      }
    } else mode = a.type
    apply()
  }
  const recovery = watchWindowDisplays(win, hold, final => {
    displaysChanged()
    if (!active()) return
    sync()
    if (!win.isVisible()) present(win, 'inactive')
    win.webContents.invalidate()
    rechecking = !final
  })
  win.once('closed', () => clearTimeout(shrink))
  win.on('hide', () => {
    if (win.isDestroyed()) return
    mode = 'idle'
    if (gesture) restore()
    else apply()
  })
  win.on('resize', () => {
    if (!display || applying || gesture || win.isDestroyed() || desktopPaused()) return
    // 居中本身会改变宽度。仅高度过渡时，外部缩放应接管旧动画，不能被其末帧改回原宽。
    if (resize.active() && returning) return
    // 忽略迟到的原生回传。175% 缩放下请求最小宽度可能得到 321 DIP，应用边框后还会再增大。
    const current = win.getBounds()
    if (current.width === measured.width) return
    // 两轮校正之间仍可在原屏原位调整宽度，末轮会读回刚保存的值。
    // 首轮前、临时备用屏、系统移窗和 DPI 仍在变化时不能污染原屏的记录。
    if (recovery.busy() && (!rechecking || current.x !== measured.x || current.y !== measured.y ||
        read()?.display !== display.id || !sameMonitor())) return
    const [clientWidth] = win.getContentSize()
    const width = clientWidth <= deskMinWidth + 2 ? deskMinWidth : clientWidth
    if (Math.abs(width - reading.width) > 2) {
      resize.stop()
      reading = constrainDesk(display.workArea, { ...reading, width })
      remember()
      apply()
    }
  })
  restore()
  sync()
  return { restore, sync, handle, dragging: () => !!gesture }
}
