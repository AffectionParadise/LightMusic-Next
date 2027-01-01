import { powerMonitor, screen, type BrowserWindow, type Display, type Rectangle } from 'electron'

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

// 拔插时主屏标识和工作区可能分批更新。只用本次枚举中有效的边界，避免回到已移除的屏幕。
export function displaySnapshot() {
  const displays = screen.getAllDisplays().filter(usableDisplay)
  if (!displays.length) return
  const id = screen.getPrimaryDisplay().id
  return { displays, primary: displays.find(d => d.id === id) ?? displays[0] }
}

// 拔插扩展坞时屏幕枚举可能短暂为空。此时保留上次布局，等显示事件重新触发测量。
export function matchingDisplay(box: Rectangle, displays = screen.getAllDisplays().filter(usableDisplay)) {
  if (!displays.length) return
  const id = screen.getDisplayMatching(box).id
  return displays.find(d => d.id === id) ?? displays[0]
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
    if (!screen.getAllDisplays().some(ready)) {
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
