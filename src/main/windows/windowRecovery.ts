import { app, powerMonitor, screen, type BrowserWindow, type Display, type Rectangle } from 'electron'

type Subscriber = { pause: () => void; resume: () => void }
const listeners = new Set<Subscriber>()
let locked = false
let sleeping = false
export const desktopPaused = () => locked || sleeping

// 这些系统状态彼此独立。锁屏时创建的窗口须继承已有状态，即使挂起和解锁事件乱序到达。
function update(lock: boolean, sleep: boolean) {
  const wasPaused = desktopPaused()
  locked = lock
  sleeping = sleep
  if (wasPaused && desktopPaused()) return
  for (const observer of listeners) {
    if (desktopPaused()) observer.pause()
    else observer.resume()
  }
}
const lock = () => update(true, sleeping)
const unlock = () => update(false, sleeping)
const suspend = () => update(locked, true)
const resume = () => update(locked, false)

export function watchDesktopPower(observer: Subscriber) {
  if (!listeners.size) {
    powerMonitor.on('lock-screen', lock)
    powerMonitor.on('unlock-screen', unlock)
    powerMonitor.on('suspend', suspend)
    powerMonitor.on('resume', resume)
  }
  listeners.add(observer)
  return () => {
    if (!listeners.delete(observer) || listeners.size) return
    powerMonitor.off('lock-screen', lock)
    powerMonitor.off('unlock-screen', unlock)
    powerMonitor.off('suspend', suspend)
    powerMonitor.off('resume', resume)
    locked = sleeping = false
  }
}

export const usableDisplay = ({ workArea }: Display) => workArea.width > 0 && workArea.height > 0

// 更换 DPI 时，新屏幕边界和旧工作区可能同时出现。只使用两者交集，完全错开时等待下一轮枚举。
export function windowDisplays() {
  return screen.getAllDisplays().filter(usableDisplay).flatMap(display => {
    const { bounds, workArea } = display
    if (!bounds) return [display]
    const x = Math.max(bounds.x, workArea.x)
    const y = Math.max(bounds.y, workArea.y)
    const width = Math.min(bounds.x + bounds.width, workArea.x + workArea.width) - x
    const height = Math.min(bounds.y + bounds.height, workArea.y + workArea.height) - y
    if (!(width > 0 && height > 0)) return []
    if (width === workArea.width && height === workArea.height) return [display]
    // Windows 强制设备比例时，Chromium 可能只对 bounds 重复换算一次。
    // 必须能由显式比例还原工作区的完整边长，真实热插拔仍按上面的交集处理。
    const scale = display.scaleFactor
    if (process.platform === 'win32' && scale > 1 &&
        (Math.abs(bounds.width * scale - workArea.width) <= 2 || Math.abs(bounds.height * scale - workArea.height) <= 2) &&
        Number(app.commandLine.getSwitchValue('force-device-scale-factor')) === scale) {
      return [{ ...display, bounds: {
        ...bounds,
        width: Math.max(Math.round(bounds.width * scale), workArea.x + workArea.width - bounds.x),
        height: Math.max(Math.round(bounds.height * scale), workArea.y + workArea.height - bounds.y)
      } }]
    }
    return [{ ...display, workArea: { x, y, width, height } }]
  })
}

// 拔插时主屏标识和工作区可能分批更新。只用本次枚举中有效的边界，避免回到已移除的屏幕。
export function displaySnapshot() {
  const displays = windowDisplays()
  if (!displays.length) return
  const id = screen.getPrimaryDisplay().id
  return { displays, primary: displays.find(d => d.id === id) ?? displays[0] }
}

// 拔插扩展坞时屏幕枚举可能短暂为空。此时保留上次布局，等显示事件重新触发测量。
export function matchingDisplay(box: Rectangle, displays = windowDisplays()) {
  if (!displays.length) return
  const id = screen.getDisplayMatching(box).id
  const match = displays.find(d => d.id === id)
  if (match) return match
  // 旧设备已下线时，保留窗口在剩余屏幕中的最大可见部分，避免跳到枚举首项。
  let best = displays[0], area = 0
  for (const display of displays) {
    const a = display.workArea
    const width = Math.min(a.x + a.width, box.x + box.width) - Math.max(a.x, box.x)
    const height = Math.min(a.y + a.height, box.y + box.height) - Math.max(a.y, box.y)
    if (width > 0 && height > 0 && width * height > area) {
      best = display
      area = width * height
    }
  }
  return best
}

// 合并变化，系统完成窗口重排后再执行一次。主动拖动取消待处理的校正。
export function watchWindowDisplays(
  win: BrowserWindow,
  hold: () => void,
  recover: (final: boolean) => void,
  ready: (display: Display) => boolean = usableDisplay
) {
  let timer: NodeJS.Timeout | undefined
  let firstPending = false
  function cancel() {
    clearTimeout(timer)
    firstPending = false
    timer = undefined
  }
  function restore(final: boolean) {
    timer = undefined
    firstPending = false
    if (desktopPaused() || win.isDestroyed() || win.isMinimized()) return
    if (!windowDisplays().some(ready)) {
      timer = setTimeout(restore, 650, final)
      return
    }
    if (!final) timer = setTimeout(restore, 900, true)
    recover(final)
  }
  function pause() {
    cancel()
    hold()
  }
  function changed() {
    // 锁屏指标不得覆盖锁屏前快照，持续的 DPI 通知也不能无限推迟首轮处理。
    if (desktopPaused() || firstPending) return
    pause()
    firstPending = true
    timer = setTimeout(restore, 160, false)
  }
  const stop = watchDesktopPower({ pause, resume: changed })
  screen.on('display-added', changed)
  screen.on('display-removed', changed)
  screen.on('display-metrics-changed', changed)
  win.once('closed', () => {
    cancel()
    stop()
    screen.off('display-added', changed)
    screen.off('display-removed', changed)
    screen.off('display-metrics-changed', changed)
  })
  return { paused: desktopPaused, busy: () => desktopPaused() || !!timer, cancel, changed }
}
