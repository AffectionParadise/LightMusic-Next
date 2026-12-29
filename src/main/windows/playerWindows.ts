import { bindMainPlayer } from './playerMainWindow'
import { createPlayerIsland } from './playerIsland'
import { createPlayerTray } from './playerTray'
import { disconnectDecisions } from '../decision'
import { app, BrowserWindow, screen, type IpcMainEvent } from 'electron'
import { join } from 'node:path'
import { acknowledge, type UpdateProgress } from '../updater'
import type { DeveloperRecorder } from '../diagnostics/recordings'
import type { PlaybackTools } from '../playback/playbackTools'
import { active, type Command } from '../../shared/model'
import { playerWindowFrames, type Role } from './playerWindowFrames'
import { miniInteraction, syncMiniWindow, type WindowEffects } from './preferenceEffects'
import { desktopWindow } from './desktop'
import { dock } from './miniDock'
import { miniBorder } from './miniBorder'
import { mainClickThrough } from './mainClickThrough'
import { DesktopSettings } from './desktopSettings'
import { backgroundTest, present } from './testWindow'
import { attachHintRegions } from './hintRegions'
import { playerSwitch } from './playerSwitch'
import { followPlayerDesktop, playerDesktop, recallPlayer } from './virtualDesktop'
import { bindPlayerDocument, loadMiniDocument, loadPlayerDocument } from './playerDocument'
import { setFloatingPin } from './floatingLayers'
import { desktopPaused } from './windowRecovery'
import { taskbarPlayback } from './taskbarPlayback'
import { miniActions } from '../../shared/miniActions'
import { creditAt, type VisitCredit } from '../../shared/trackCredits'
import type { Library } from '../library/library'
import { canPublishWindow, ownsWindow } from './windowOwnership'

export type { Role }
export type PlayerWindows = ReturnType<typeof createPlayerWindows>
export function createPlayerWindows({
  lib,
  refresh,
  broadcast,
  isExiting,
  command,
  base,
  dir,
  root,
  recorder,
  reportUpdate,
  tools,
  windows,
  icon,
  appTitle,
  sendState,
  resetSender,
  syncThrottling,
  stopPlayback
}: {
  lib: Library
  refresh: () => void
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  isExiting: () => boolean
  command: (c: Command, fromDownload?: boolean) => Promise<string>
  base: string
  dir: string
  root: string
  recorder: DeveloperRecorder
  reportUpdate: UpdateProgress
  tools: PlaybackTools
  windows: Map<Role, BrowserWindow>
  icon: Electron.NativeImage
  appTitle: string
  sendState: (window: BrowserWindow) => void
  resetSender: (window: BrowserWindow) => void
  syncThrottling: () => void
  stopPlayback: () => void
}) {
  const s = lib.s
  let switching: ReturnType<typeof playerSwitch> | undefined
  let mainBinding: ReturnType<typeof bindMainPlayer> | undefined
  let desktopDock: ReturnType<typeof desktopWindow> | undefined
  let miniDock: ReturnType<typeof dock> | undefined
  const taskbarSync = new Set<() => void>()
  const shortcutCapture = new WeakSet<IpcMainEvent['sender']>()
  const trayControl = createPlayerTray({
    root,
    base,
    dir,
    tools,
    command,
    icon,
    appTitle,
    s,
    bring,
    visitCredit: (target) => visitCredit(target),
    main: () => windows.get('main')
  })
  const { trayActions, refreshDock, createTray, available: hasTray } = trayControl
  const desktopSettings = new DesktopSettings({
    state: () => s,
    main: () => windows.get('main'),
    tray: hasTray,
    notify: () => {
      if (isExiting()) return
      const main = windows.get('main')
      if (main) sendState(main)
      trayControl.refresh()
      if (s.windowing?.wallpaper === 'error') trayActions()
      lib.later()
    },
    url: base + '#wallpaper',
    preload: join(dir, '../preload/wallpaper.cjs')
  })
  const frames = playerWindowFrames({
    s,
    mainWindow: () => windows.get('main'),
    savedBounds: (role) => lib.bounds[role],
    dir,
    icon,
    appTitle
  })
  const desktopAllowed = () => !isExiting() && s.desktop && !(s.prefs.hideDeskVideo && active(s)?.video)
  const pointerLock = mainClickThrough(
    () => screen.getCursorScreenPoint(),
    () =>
      !backgroundTest &&
      !isExiting() &&
      !s.mini &&
      hasTray() &&
      !!s.windowing?.tray &&
      !s.windowing.wayland,
    (enabled) => {
      s.mainClickThrough = enabled
      if (!isExiting()) {
        broadcast('state', s)
        trayControl.refresh()
      }
    }
  )
  function miniLocked() {
    return miniInteraction(s.prefs, hasTray(), process.platform === 'darwin').locked
  }
  function applyMiniInteraction() {
    const mini = windows.get('mini')
    if (!mini || mini.isDestroyed() || backgroundTest) return
    const state = miniInteraction(s.prefs, hasTray(), process.platform === 'darwin')
    syncMiniWindow(mini, state, () => miniDock?.panel(null))
  }
  const material = () => mainBinding?.material()
  function show(role: Role, passiveRetry = false) {
    const old = windows.get(role)
    if (old && !old.isDestroyed()) {
      if (role === 'desktop') {
        if (!desktopPaused() && desktopAllowed()) present(old, 'inactive')
        return old
      }
      recallPlayer()
      present(old, 'focus')
      return old
    }
    const desk = role === 'desktop'
    const main = role === 'main'
    const { w, transparent } = frames.create(role)
    windows.set(role, w)
    const current = () => ownsWindow(windows.get(role), w)
    const activeWindow = () => canPublishWindow(windows.get(role), w, isExiting())
    if (!desk) followPlayerDesktop(w)
    let retryOpaque = false
    attachHintRegions(w, desk ? () => !!desktopDock?.dragging() : undefined)
    if (process.platform === 'win32' && !desk && !backgroundTest) {
      const sync = taskbarPlayback(
        w,
        root,
        () => s,
        () => isExiting() || (hasTray() && (main ? s.prefs.hideTaskbarIcon : s.prefs.miniSkipTaskbar)),
        (type) => { if (activeWindow()) void command({ type }) }
      )
      taskbarSync.add(sync)
      w.once('closed', () => taskbarSync.delete(sync))
    }
    bindPlayerDocument(w, {
      current,
      resetSender,
      main: main ? { disconnect: disconnectDecisions, stopPlayback } : undefined
    })
    if (main) {
      recorder.attach(w.webContents)
      mainBinding = bindMainPlayer(w, transparent, {
        lib, current, activeWindow, desktopSettings, shortcutCapture, broadcast, sendState, syncThrottling,
        interrupt: () => switching?.interrupt(s.mini)
      })
    }
    if (role === 'mini') miniBorder(w)
    if (role === 'mini')
      miniDock = dock(
        w,
        () => s.prefs,
        (b, a) => {
          if (!activeWindow()) return
          lib.bounds.mini = b
          Object.assign(s.prefs, a)
          refresh()
        },
        {
          transparent,
          fallback: frames.miniWorkArea,
          active: () => activeWindow() && s.mini && !!switching,
          failed: () => {
            if (!activeWindow() || !s.mini) return
            if (transparent) {
              frames.disableTransparentMini()
              retryOpaque = true
            }
            w.destroy()
          }
        }
      )
    if (role === 'mini') applyMiniInteraction()
    if (main) {
      playerDesktop(() => ({
        player: windows.get(s.mini ? 'mini' : 'main') ?? windows.get('main'),
        skip: hasTray() && (s.mini ? s.prefs.miniSkipTaskbar : s.prefs.hideTaskbarIcon)
      }))
    }
    if (desk) {
      desktopDock = desktopWindow(
        w,
        () => windows.get('main'),
        () => s.prefs,
        () => lib.bounds.desktop,
        (b) => {
          if (!activeWindow()) return
          lib.bounds.desktop = b
          lib.later()
        },
        () => activeWindow() && desktopAllowed()
      )
    }
    w.on('close', (e) => {
      if (!activeWindow()) return
      e.preventDefault()
      if (main) void closeMain()
      else toggleWindow(role)
    })
    w.on('closed', () => {
      if (!current()) return
      windows.delete(role)
      if (main) {
        mainBinding = undefined
        stopPlayback()
      }
      if (role === 'mini') {
        switching?.finish(false)
        switching = undefined
        miniDock = undefined
        if (s.mini && !isExiting()) {
          s.mini = false
          const player = windows.get('main')
          if (player && !player.isDestroyed()) {
            // 恢复渲染进程不意味着要激活播放器。
            present(player, 'inactive')
            if (retryOpaque) {
              s.mini = true
              show('mini', true)
              return
            }
            player.webContents.send(
              'mini-failure',
              s.prefs.language === 'en'
                ? 'Mini player unavailable. Returned to the main window.'
                : '迷你播放器未能显示，已返回主窗口。'
            )
            refresh()
          }
        }
      }
      if (desk) desktopDock = undefined
    })
    if (role === 'mini') {
      loadMiniDocument(w, base + '#mini', activeWindow, (canActivate) => {
        const player = windows.get('main')
        if (!player || player.isDestroyed() || !miniDock || switching) return false
        switching = playerSwitch(player, w, miniDock.shift, transparent)
        if (s.mini) switching.switchTo(true, s.prefs.reduce, !passiveRetry && !miniLocked() && canActivate)
        return true
      })
      return w
    }
    loadPlayerDocument(w, base + '#' + role, main, activeWindow, (switchedAway) => {
      if (main)
        acknowledge(w, (updated) => {
          // 启动后立即发起的检查优先于重启通知。
          if (!activeWindow() || s.updateFeedback) return
          const en = s.prefs.language === 'en'
          const message = updated
            ? en
              ? 'Started the new version of LightMusic'
              : '已启动新版 LightMusic'
            : en
              ? 'Update failed. Still using LightMusic'
              : '更新未完成，继续使用 LightMusic'
          reportUpdate(message + ' ' + app.getVersion(), updated ? 'success' : 'error', true)
        })
      if (
        main
          ? !s.mini && !(hasTray() && s.prefs.startup === 'tray')
          : !desktopPaused() && desktopAllowed()
      ) {
        present(w, desk || switchedAway ? 'inactive' : 'normal')
      }
    })
    return w
  }
  function toggleWindow(role: 'mini' | 'desktop') {
    // 已有 BrowserWindow 无法切换透明与不透明合成，须在主播放器仍掌控时重建。
    if (role === 'mini' && !s.mini && miniDock && miniDock.transparent !== frames.transparentMini())
      windows.get('mini')?.destroy()
    s[role] = !s[role]
    if (role === 'mini') {
      recallPlayer()
      // 迷你窗口首帧就绪前保持主窗口画面。
      if (switching) switching.switchTo(s.mini, s.prefs.reduce, !s.mini || !miniLocked())
      else if (!s.mini) show('main')
      else if (!windows.has('mini')) show('mini')
    } else if (s.desktop) show('desktop')
    else windows.get('desktop')?.hide()
    refresh()
  }
  function bring() {
    pointerLock.stop()
    if (s.mini) toggleWindow('mini')
    else {
      const w = show('main')
      if (w.isMinimized()) w.restore()
    }
  }
  const visitCredit: VisitCredit = (target) => {
    bring()
    windows.get('main')?.webContents.send('track-credit', target)
  }
  function finishClose(action: 'hide' | 'mini' | 'exit', remember = false) {
    if (action === 'hide' && !hasTray()) return
    if (remember) {
      s.prefs.close = action
      refresh()
    }
    if (action === 'exit') app.quit()
    else if (action === 'mini') {
      if (!s.mini) toggleWindow('mini')
    } else {
      mainBinding?.recovery.hide()
      windows.get('main')?.hide()
    }
  }
  function closeMain() {
    const action = s.prefs.close
    if (action === 'exit' || action === 'mini' || (action === 'hide' && hasTray()))
      return finishClose(action)
    const main = windows.get('main')
    if (!main || main.isDestroyed() || main.webContents.isCrashed()) return app.quit()
    if (!main.isVisible() || main.isMinimized()) bring()
    main.webContents.send('close-request', hasTray())
  }
  const island = createPlayerIsland({
    lib, base, dir, command, refresh, broadcast, isExiting, visitCredit,
    mainWindow: () => windows.get('main')
  })
  function sync() {
    const desk = windows.get('desktop')
    if (desk && s.desktop && !desktopPaused() && !desk.isDestroyed()) {
      if (!desktopAllowed()) desk.hide()
      else if (!desk.isVisible()) present(desk, 'inactive')
    }
    trayControl.refresh()
    if (!isExiting()) for (const sync of taskbarSync) sync()
  }
  function restore(packed: boolean) {
    applyMiniInteraction()
    material()
    if (!packed) return
    if (s.desktop) show('desktop')
    else windows.get('desktop')?.hide()
    desktopDock?.restore()
    desktopDock?.sync()
    desktopSettings.sync()
    trayActions()
    for (const [role, w] of windows)
      if (role === 'mini') {
        setFloatingPin(w, s.prefs.miniTop)
        miniDock?.reset(frames.miniBounds())
      }
  }
  function applySettings(changed: WindowEffects) {
    if (changed.miniInteraction) applyMiniInteraction()
    if (changed.pip) mainBinding?.floatingVideo.settings()
    if (changed.desktop) desktopSettings.sync()
    if (changed.resize) mainBinding?.resize()
    if (changed.dock) miniDock?.reset()
    if (changed.miniCorners) miniDock?.refreshCorners()
    if (changed.shadow)
      for (const [role, w] of windows)
        if (!w.isDestroyed()) w.setHasShadow(role !== 'desktop' && s.prefs.shadow)
    if (changed.material) material()
    if (changed.language) trayActions()
    if (changed.lyrics) desktopDock?.sync()
    if (changed.miniTop) setFloatingPin(windows.get('mini'), s.prefs.miniTop)
  }
  async function handle(c: Command, main: BrowserWindow): Promise<string> {
    if (c.type === 'videoPip') {
      const ok =
        c.action === 'prepare'
          ? mainBinding?.floatingVideo.prepare(c.id, c.session, c.aspect)
          : mainBinding?.floatingVideo.control(c)
      return ok ? '' : 'Video window unavailable'
    }
    switch (c.type) {
      case 'recenter':
        if (s.desktop) desktopDock?.restore(true)
        break
      case 'miniMenu':
        if (s.mini) miniDock?.panel(c.panel, s.queue.length)
        return ''
      case 'trackCredit': {
        if (c.session !== s.session) return '不可用'
        const track = c.entry
          ? s.mini && s.queue.some((row) => row.key === c.entry && row.id === c.id) && s.tracks[c.id]
          : active(s)
        if (!track || track.id !== c.id) return '不可用'
        const target = creditAt(track, c.slot)
        if (!target) return '不可用'
        visitCredit(target)
        return ''
      }
      case 'miniAction': {
        if (!s.mini) return '不可用'
        if (c.action === 'quit') return command({ type: 'quit' })
        if (c.action === 'movie') {
          miniDock?.panel(null)
          bring()
          windows.get('main')?.webContents.send('track-tool', 'settings:lyrics:movie')
          return ''
        }
        const t = active(s)
        if (c.action === 'sleepTimer' ? !s.tools : !miniActions(t, s.prefs.style)[c.action]) return '不可用'
        if (c.action === 'download') return command({ type: 'download', id: t.id })
        bring()
        windows.get('main')?.webContents.send('track-tool', c.action)
        return ''
      }
      case 'islandPosition':
        return island.handle(c)
      case 'island':
        return island.handle({ type: 'island' })
      case 'mini':
      case 'desktop':
        toggleWindow(c.type)
        return ''
      case 'unlock':
        s.prefs.lock = false
        desktopDock?.sync()
        break
      case 'musicAccounts':
        bring()
        windows.get('main')?.webContents.send('track-tool', 'settings:sources')
        return ''
      case 'main':
        bring()
        return ''
      case 'closeChoice':
        finishClose(c.action, c.remember)
        return ''
      case 'close':
        closeMain()
        return ''
      case 'quit':
        app.quit()
        return ''
      case 'mainClickThrough':
        if (!c.enabled) pointerLock.stop()
        else if (!pointerLock.start(main))
          return s.prefs.language === 'en'
            ? 'Click-through requires a visible window and a working tray.'
            : '点击穿透需要主窗口可见且托盘可用。'
        return ''
      case 'fullscreen':
        desktopSettings.fullscreen(main)
        return ''
      case 'wallpaperMode':
        if (main !== windows.get('main') || !await mainBinding?.toggleWallpaper()) return ''
        trayActions()
        break
      case 'min':
        desktopSettings.minimize(main)
        return ''
      case 'max':
        desktopSettings.toggleMaximize(main)
        return ''
      default:
        return '操作不可用'
    }
    refresh()
    return ''
  }
  function closeAfterSave() {
    // 托盘退出后隐藏或暂停的渲染端仍可否决 beforeunload。仅在曲库最后写入后关闭自有播放器窗口，
    // 保留浏览器登录和外部工具的关闭保护。
    const players = [...windows.values()].filter((w) => !w.isDestroyed())
    for (const win of players)
      if (!win.webContents.isDestroyed())
        win.webContents.once('will-prevent-unload', (e) => e.preventDefault())
    const deadline = setTimeout(() => {
      for (const win of players) if (!win.isDestroyed()) win.destroy()
      if (!BrowserWindow.getAllWindows().length) app.quit()
    }, 3500)
    deadline.unref()
    app.once('will-quit', () => clearTimeout(deadline))
  }
  return {
    closeAfterSave,
    bring,
    show,
    material,
    sync,
    restore,
    applySettings,
    handle,
    createTray,
    trayActions,
    refreshDock,
    captureShortcut(sender: Electron.WebContents, active: boolean) {
      if (active) shortcutCapture.add(sender)
      else shortcutCapture.delete(sender)
    },
    desktopAction(value: unknown) {
      desktopDock?.handle(value)
    },
    start: () => desktopSettings.start(),
    refreshTray: () => trayControl.refresh(),
    needsMotion: () => !!mainBinding?.floatingVideo.active() || (island.active() && s.playing),
    broadcast(channel: string, value: unknown) {
      desktopSettings.broadcast(channel, value)
      island.broadcast(channel, value)
    },
    close() {
      mainBinding?.floatingVideo.flush()
      disconnectDecisions()
      desktopSettings.dispose()
      pointerLock.stop()
      island.close()
      switching?.finish(s.mini)
      trayControl.dispose()
    }
  }
}
