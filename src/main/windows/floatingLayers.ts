import type { BrowserWindow } from 'electron'
import { restoreTaskbarLayer, watchIslandForeground } from './islandTaskbar'
import { backgroundTest } from './testWindow'
import { desktopPaused } from './windowRecovery'

// 所有置顶播放器共用前台观察器，全屏切换可在不触发前台事件时调整同一前台 HWND。
const windows = new Map<BrowserWindow, () => boolean>()
let unwatch: (() => void) | undefined
let interval: NodeJS.Timeout | undefined
let pending: NodeJS.Immediate | undefined

const players = new WeakSet<BrowserWindow>()

function restore(win: BrowserWindow) {
  return players.has(win) ? restoreTaskbarLayer(win, false, true) : restoreTaskbarLayer(win, false)
}

function sync() {
  if (desktopPaused()) return
  for (const [win, pinned] of windows) {
    if (!win.isDestroyed() && win.isVisible() && !win.isMinimized() && pinned())
      restore(win)
  }
}

function onForeground(activation = true) {
  // 原生观察器已在 WinEvent 钩子外合并移动。
  // 再等一轮事件循环可能使不失焦切换显示模式的游戏首帧仍被歌词或画中画遮挡。
  if (activation) return schedule()
  clearImmediate(pending)
  pending = undefined
  sync()
}

function schedule() {
  pending ??= setImmediate(() => {
    pending = undefined
    sync()
  })
}

// 设置广播与两轮唤醒共用同一策略，让出前先调用 setAlwaysOnTop(true) 会在视频上闪现。
export function setFloatingPin(win: BrowserWindow | undefined, enabled: boolean) {
  if (!win || backgroundTest || win.isDestroyed() || desktopPaused()) return
  if (enabled && process.platform === 'win32' && win.isVisible() && !win.isMinimized()) {
    if (restore(win) !== undefined) return
  }
  if (enabled !== win.isAlwaysOnTop()) win.setAlwaysOnTop(enabled)
}

export function watchFloatingLayer(win: BrowserWindow, pinned: () => boolean, role?: 'player') {
  if (process.platform !== 'win32' || backgroundTest) return
  if (role === 'player') players.add(win)
  function show() {
    if (!windows.size) {
      unwatch = watchIslandForeground(onForeground)
      interval = setInterval(sync, 250)
    }
    windows.set(win, pinned)
    schedule()
  }
  function hide() {
    if (!windows.delete(win) || windows.size) return
    unwatch?.()
    unwatch = undefined
    clearInterval(interval)
    clearImmediate(pending)
    interval = pending = undefined
  }
  win.on('show', show)
  win.on('restore', show)
  win.on('always-on-top-changed', schedule)
  win.on('hide', hide)
  win.on('minimize', hide)
  win.once('closed', hide)
  if (win.isVisible()) show()
}
