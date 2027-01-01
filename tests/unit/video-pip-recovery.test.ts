import { EventEmitter } from 'node:events'
import { screen, type BrowserWindow, type Rectangle } from 'electron'
import { expect, it, vi } from 'vitest'
import { defaults } from '../../src/shared/model'
import { videoPip } from '../../src/main/windows/videoPip'

const home = { id: 1, workArea: { x: 0, y: 0, width: 1600, height: 1000 } }
let online = home
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: false }) },
    powerMonitor: new EventEmitter(),
    screen: Object.assign(new EventEmitter(), {
      getAllDisplays: () => [online],
      getDisplayMatching: () => home
    })
  }
})
vi.mock('../../src/main/windows/testWindow', () => ({ backgroundTest: true, testWindowOptions: {} }))
vi.mock('../../src/main/windows/virtualDesktop', () => ({ followPlayerDesktop: vi.fn() }))
vi.mock('../../src/main/windows/displaySession', () => ({ playerUI: {} }))
vi.mock('../../src/main/windows/windowBorder', () => ({ bindAuxiliaryBorder: vi.fn() }))
vi.mock('../../src/main/windows/floatingLayers', () => ({ watchFloatingLayer: vi.fn(), setFloatingPin: vi.fn() }))

it('画中画在屏幕恢复末帧之后收到窗口管理器的舍入回报，仍保留原始边距', () => {
  vi.useFakeTimers()
  const open = vi.fn()
  const web = Object.assign(new EventEmitter(), { setWindowOpenHandler: open })
  const main = Object.assign(new EventEmitter(), {
    webContents: web, isMinimized: () => false, getBounds: () => home.workArea
  })
  const write = vi.fn()
  const pip = videoPip(main as unknown as BrowserWindow, () => 1, vi.fn(), {
    prefs: () => ({ ...defaults, pipLock: true, pipSnap: true, rememberPip: true, reduce: true }),
    read: () => undefined,
    write
  })
  const initial = { x: 1096, y: 688, width: 480, height: 288 }
  let rect = initial
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), { setWindowOpenHandler: vi.fn(), invalidate: vi.fn() }),
    isMinimized: () => false, isDestroyed: () => false, isVisible: () => true,
    setMinimumSize: vi.fn(), setAspectRatio: vi.fn(), getBounds: () => rect,
    getContentBounds: () => {
      if (online.id === 5) return { ...rect, x: rect.x - 1, width: rect.width + 3, height: rect.height + 2 }
      if (online.id === 3) return { ...rect, width: rect.width + 2 }
      if (online.id === 4) return { ...rect, height: rect.height + 1 }
      return rect
    },
    setBounds: (bounds: Rectangle) => {
      if (online.id === 5) {
        const [w, h] = win.setMinimumSize.mock.calls.at(-1)!
        rect = { ...bounds, width: Math.max(w, bounds.width), height: Math.max(h, bounds.height) }
        return
      }
      rect = online.id === 3 ? { ...bounds, width: bounds.width + 1 } : bounds
      if (online.id === 4) rect = { ...bounds, y: bounds.y + 1 }
    }
  })
  try {
    expect(pip.prepare('pip', 1, 5 / 3)).toBe(true)
    const grant = open.mock.calls[0][0]({ url: 'about:blank', frameName: 'pip', disposition: 'foreground-tab' })
    expect(grant.overrideBrowserWindowOptions).toMatchObject(initial)
    web.emit('did-create-window', win)
    // 连续重排会超过首帧等待时限。按真实顺序交接画面，避免把窗口当作未完成加载的孤窗。
    expect(pip.control({ type: 'videoPip', session: 1, action: 'show' })).toBe(true)
    online = { id: 2, workArea: { x: 52, y: 70, width: 840, height: 580 } }
    screen.emit('display-removed')
    vi.advanceTimersByTime(1060)
    expect(rect).toMatchObject({ x: 404, width: 480, height: 288 })
    // X11 可能在 setBounds 返回且第二轮定位结束后补发一像素的客户区变化。
    rect = { ...rect, height: rect.height + 1 }
    win.emit('resize')
    vi.advanceTimersByTime(350)
    expect(write).not.toHaveBeenCalled()
    if (process.platform === 'win32') {
      // 125% 下窗口仍在屏内，但客户区底边为 333，工作区底边为 332。应借用上方空间，保持高度。
      const workArea = { x: 52, y: 70, width: 408, height: 262 }
      online = { id: 4, workArea }
      screen.emit('display-added')
      vi.advanceTimersByTime(1060)
      expect(win.getContentBounds()).toEqual({ x: 52, y: 86, width: 408, height: 246 })
      // 175% 下两侧均无余量，只有请求更窄的原生窗口才能容纳实际客户区。
      online = { id: 3, workArea }
      screen.emit('display-added')
      vi.advanceTimersByTime(1060)
      expect(win.getContentBounds().width).toBe(408)
      expect(write).not.toHaveBeenCalled()
    }
    if (process.platform === 'win32') {
      // 175% 的 320 × 180 工作区，原生请求必须能收至 317 × 178，才能容纳最终客户区。
      online = { id: 5, workArea: { x: 55, y: 75, width: 320, height: 180 } }
      screen.emit('display-added')
      vi.advanceTimersByTime(1060)
      expect(win.getContentBounds()).toEqual(online.workArea)
      expect(write).not.toHaveBeenCalled()
    }
    online = home
    screen.emit('display-added')
    vi.advanceTimersByTime(1060)
    expect(win.setMinimumSize).toHaveBeenLastCalledWith(320, 180)
    expect(rect).toEqual(initial)
    expect(write).toHaveBeenLastCalledWith({ display: home, bounds: initial })
    win.emit('will-move')
    rect = { ...rect, x: 1104, y: 695 }
    win.emit('moved')
    vi.advanceTimersByTime(400)
    expect(rect).toMatchObject({ x: 1120, y: 712 })
  } finally {
    online = home
    win.emit('closed')
    vi.useRealTimers()
  }
})
