import { miniFrameInterval } from '../../core/mini'
import { backgroundTest, present } from '../windows/testWindow'
import { screen, type BrowserWindow } from 'electron'

// 0 = full player, 1 = mini. Both windows use the same clock; a reversal
// continues at the current displacement instead of replaying the entrance.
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
    // Windows already composites the mini HWND per pixel. Changing its native
    // layered alpha (especially showing it at zero) can leave the surface blank.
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
    // Move the main surface inside its existing window, including when maximized.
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
