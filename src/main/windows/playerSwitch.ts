import { miniFrameInterval } from '../../core/mini'
import { backgroundTest, present } from './testWindow'
import type { BrowserWindow } from 'electron'
import { matchingDisplay } from './windowRecovery'

// 0 表示完整播放器，1 表示迷你模式。两窗共用时钟，反向时从当前位移继续，避免重播入场。
export function playerSwitch(main: BrowserWindow, mini: BrowserWindow, shift: (dy?: number) => void, transparent: boolean) {
  let timer: NodeJS.Timeout | undefined
  // 移动、显示或隐藏原生窗口可能同步触发中断或反向交接。首帧尚未安装计时器，也要核对归属。
  let revision = 0
  let active = false
  let phase = 0,
    direction = 1,
    travel = 0
  const begin = (switching: boolean) => {
    clearInterval(timer)
    timer = undefined
    active = switching
    return ++revision
  }
  const fade = (w: BrowserWindow, alpha: number) => {
    if (w.isDestroyed()) return
    // Windows 已逐像素合成迷你窗口。改动原生分层透明度，特别是以零透明度显示，可能导致画面空白。
    if (w === mini && process.platform === 'win32') {
      if (transparent) w.webContents.send('mini-opacity', alpha)
    } else if (!backgroundTest && process.platform !== 'linux') w.setOpacity(alpha)
  }
  function finish(toMini: boolean) {
    const id = begin(false)
    phase = Number(toMini)
    const hidden = toMini ? main : mini
    if (!hidden.isDestroyed()) hidden.hide()
    if (id !== revision) return
    shift()
    if (id !== revision) return
    if (!main.isDestroyed()) main.webContents.send('player-offset', 0)
    fade(main, 1)
    if (id === revision) fade(mini, 1)
  }
  function paint(id: number) {
    // 主界面在原窗口内部移动，最大化时也一样。
    main.webContents.send('player-offset', -direction * 26 * phase)
    shift(direction * Math.round(travel * (1 - phase)))
    if (id !== revision) return
    fade(main, 1 - phase)
    if (id === revision) fade(mini, phase)
  }
  function switchTo(toMini: boolean, reduce: boolean, activate = true) {
    const next = toMini ? mini : main,
      prev = toMini ? main : mini
    const animate = !reduce && prev.isVisible() && !prev.isMinimized()
    const reversing = active
    const id = begin(true)
    if (activate && next.isMinimized()) next.restore()
    if (id !== revision) return
    const b = animate && mini.getBounds()
    const monitor = b && matchingDisplay(b)
    if (!b || !monitor) {
      present(next, activate ? 'focus' : 'inactive')
      if (id === revision) finish(toMini)
      return
    }
    const { workArea, displayFrequency } = monitor
    if (!reversing) {
      // 缩放切换时可移动空间可能比入场距离短。反向保留原路径，避免重新计算首帧。
      const up = b.y - workArea.y
      const down = workArea.y + workArea.height - b.y - b.height
      direction = down > up ? 1 : -1
      travel = Math.min(44, Math.max(0, up, down))
      phase = Number(!toMini)
    }
    paint(id)
    if (id !== revision) return
    present(next, activate ? 'focus' : 'inactive')
    if (id !== revision) return
    const start = performance.now(),
      from = phase,
      target = Number(toMini)
    const duration = Math.max(70, 230 * Math.abs(target - from))
    timer = setInterval(() => {
      if (id !== revision) return
      const t = Math.min(1, (performance.now() - start) / duration)
      if (t === 1 || main.isDestroyed() || mini.isDestroyed()) return finish(toMini)
      phase = from + (target - from) * t * t * (3 - 2 * t)
      paint(id)
    }, miniFrameInterval(displayFrequency))
  }
  return { switchTo, finish, interrupt: (toMini: boolean) => {
    if (active) finish(toMini)
  } }
}
