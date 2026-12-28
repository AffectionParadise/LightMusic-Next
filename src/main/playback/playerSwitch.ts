import { miniFrameInterval } from '../../core/mini'
import { backgroundTest, present } from '../windows/testWindow'
import { screen, type BrowserWindow } from 'electron'

// 0 表示完整播放器，1 表示迷你模式。两窗共用时钟，反向时从当前位移继续，避免重播入场。
export function playerSwitch(main: BrowserWindow, mini: BrowserWindow, shift: (dy?: number) => void, transparent: boolean) {
  let timer: NodeJS.Timeout | undefined
  let phase = 0,
    direction = 1
  const stop = () => {
    clearInterval(timer)
    timer = undefined
  }
  const fade = (w: BrowserWindow, alpha: number) => {
    if (w.isDestroyed()) return
    // Windows 已逐像素合成迷你窗口。改动原生分层透明度，特别是以零透明度显示，可能导致画面空白。
    if (w === mini && process.platform === 'win32') {
      if (transparent) w.webContents.send('mini-opacity', alpha)
    } else if (!backgroundTest && process.platform !== 'linux') w.setOpacity(alpha)
  }
  function finish(toMini: boolean) {
    stop()
    const hidden = toMini ? main : mini
    if (!hidden.isDestroyed()) hidden.hide()
    shift()
    if (!main.isDestroyed()) main.webContents.send('player-offset', 0)
    fade(main, 1)
    fade(mini, 1)
    phase = Number(toMini)
  }
  function paint() {
    // 主界面在原窗口内部移动，最大化时也一样。
    main.webContents.send('player-offset', -direction * 26 * phase)
    shift(direction * Math.round(44 * (1 - phase)))
    fade(main, 1 - phase)
    fade(mini, phase)
  }
  function switchTo(toMini: boolean, reduce: boolean, activate = true) {
    const next = toMini ? mini : main,
      prev = toMini ? main : mini
    const animate = !reduce && prev.isVisible() && !prev.isMinimized()
    if (activate && next.isMinimized()) next.restore()
    if (!animate) {
      present(next, activate ? 'focus' : 'inactive')
      finish(toMini)
      return
    }
    const b = mini.getBounds()
    const { workArea, displayFrequency } = screen.getDisplayMatching(b)
    if (!timer) {
      direction = b.y + b.height / 2 < workArea.y + workArea.height / 2 ? 1 : -1
      phase = Number(!toMini)
    }
    stop()
    paint()
    present(next, activate ? 'focus' : 'inactive')
    const start = performance.now(),
      from = phase,
      target = Number(toMini)
    const duration = Math.max(70, 230 * Math.abs(target - from))
    timer = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / duration)
      if (t === 1 || main.isDestroyed() || mini.isDestroyed()) return finish(toMini)
      phase = from + (target - from) * t * t * (3 - 2 * t)
      paint()
    }, miniFrameInterval(displayFrequency))
  }
  return { switchTo, finish, interrupt: (toMini: boolean) => {
    if (timer) finish(toMini)
  } }
}
