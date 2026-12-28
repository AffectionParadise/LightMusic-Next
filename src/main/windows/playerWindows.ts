import { createPlayerTray } from './playerTray'
import { ask, disconnectDecisions } from '../decision'
import { app, BrowserWindow, screen, type IpcMainEvent } from 'electron'
import { join } from 'node:path'
import { acknowledge, type UpdateProgress } from '../updater'
import type { DeveloperRecorder } from '../diagnostics/recordings'
import type { PlaybackTools } from '../playback/playbackTools'
import { active, type Command } from '../../shared/model'
import { fitWindow, mainBounds } from '../../core/layout'
import { miniPlacement } from '../../core/mini'
import { playbackSurface } from '../../shared/windowOptions'
import { miniInteraction, syncMiniWindow, windowPin, type WindowEffects } from './preferenceEffects'
import { desktopWindow } from './desktop'
import { deskHeight, deskTools, restoreDesk } from '../../core/desktop'
import { dock } from './miniDock'
import { miniBorder } from './miniBorder'
import { displayPartition, playbackRendererOptions, playerUI } from './displaySession'
import { mainClickThrough } from './mainClickThrough'
import { DesktopSettings } from './desktopSettings'
import { needsClientFrame } from './mainCorners'
import { resizeBacking } from './resizeBacking'
import { IslandMemory } from './islandMemory'
import { musicIsland } from './island'
import { backgroundTest, present, testWindowOptions } from './testWindow'
import { videoPip } from './videoPip'
import { attachHintRegions } from './hintRegions'
import { playerSwitch } from './playerSwitch'
import { watchMainWindow } from './mainRecovery'
import { followPlayerDesktop, playerDesktop, recallPlayer } from './virtualDesktop'
import { currentForeground } from './islandTaskbar'
import { setFloatingPin } from './floatingLayers'
import { desktopPaused } from './windowRecovery'
import { taskbarPlayback } from './taskbarPlayback'
import { miniActions } from '../../shared/miniActions'
import { creditAt, type VisitCredit } from '../../shared/trackCredits'
import type { Library } from '../library/library'
import { mediaLyrics } from '../../services/lyrics/songLyrics'
import { lyrics, search } from '../../services/online'

export type Role = 'main' | 'mini' | 'desktop'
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
  let mainRecovery: ReturnType<typeof watchMainWindow> | undefined
  let desktopDock: ReturnType<typeof desktopWindow> | undefined
  let miniDock: ReturnType<typeof dock> | undefined
  let floatingVideo: ReturnType<typeof videoPip> | undefined
  const taskbarSync = new Set<() => void>()
  let island: ReturnType<typeof musicIsland> | undefined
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
  function miniWorkArea() {
    const player = windows.get('main')
    return player && !player.isDestroyed()
      ? screen.getDisplayMatching(player.isMinimized() ? player.getNormalBounds() : player.getBounds())
          .workArea
      : screen.getPrimaryDisplay().workArea
  }
  let miniSurfaceFailed = false
  function acceleratedCompositor() {
    return (
      app.isHardwareAccelerationEnabled() &&
      !/disabled|software|unavailable/.test(app.getGPUFeatureStatus().gpu_compositing)
    )
  }
  function transparentMini() {
    if (process.platform !== 'win32' || s.prefs.miniCompatibility || miniSurfaceFailed) return false
    return acceleratedCompositor()
  }
  function fit(role: 'main' | 'mini', box = lib.bounds[role]) {
    if (role === 'mini') return miniPlacement(box, screen.getAllDisplays(), miniWorkArea(), s.prefs)
    const areas = screen
      .getAllDisplays()
      .map((d) => d.workArea)
      .filter((a) => a.width > 0 && a.height > 0)
    if (!areas.length) return
    const primary = screen.getPrimaryDisplay().workArea
    return fitWindow(box, primary.width > 0 && primary.height > 0 ? primary : areas[0], areas, 690, 490)
  }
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
  let playerPageVisible = false
  let alphaMainWindow = false
  function material() {
    const w = windows.get('main')
    if (!w) return
    const winBuild = process.platform === 'win32' ? Number(process.getSystemVersion().split('.')[2]) : 0
    const surface = playbackSurface(
      s.prefs.playerMaterial,
      playerPageVisible,
      process.platform,
      winBuild,
      alphaMainWindow,
      s.prefs.material
    )
    const selected = surface.override ?? s.prefs.material
    s.playerSurface = surface.override ?? surface.status
    s.materialActive = false
    try {
      if (process.platform === 'darwin') {
        const enabled = selected === 'acrylic' || selected === 'transparent'
        w.setVibrancy(selected === 'acrylic' ? 'under-window' : null)
        w.setBackgroundColor(enabled ? '#00000000' : '#101927')
        s.materialActive = enabled
        return
      }
      if (process.platform !== 'win32') return
      const kind = selected === 'mica' ? 'mica' : selected === 'acrylic' ? 'acrylic' : 'none'
      if (!alphaMainWindow) w.setBackgroundMaterial(kind)
      s.materialActive =
        selected === 'transparent' || (!alphaMainWindow && kind !== 'none' && winBuild >= 22621)
      // 即使离开播放页也要保持半透明边缘透明。
      w.setBackgroundColor(alphaMainWindow || s.materialActive ? '#00000000' : '#101927')
    } catch {
      s.materialActive = false
      if (surface.override) s.playerSurface = 'unavailable'
    }
  }
  function show(role: Role, passiveRetry = false) {
    const old = windows.get(role)
    if (old && !old.isDestroyed()) {
      if (role === 'desktop') {
        if (!desktopPaused() && !(s.prefs.hideDeskVideo && active(s)?.video)) present(old, 'inactive')
        return old
      }
      recallPlayer()
      present(old, 'focus')
      return old
    }
    // Windows 可能在抽屉展开前把 miniDock 动态窗口区域外部填白，此处让桌面透出。
    const desk = role === 'desktop',
      main = role === 'main',
      // Windows 10 软件合成时，移动边缘对侧可能出现未绘制的黑条。CSS 保持普通页面背景不透明，
      // 让合成器在下层保留上一帧客户区。
      softwareFrame = main && needsClientFrame() && !acceleratedCompositor(),
      transparent =
        desk ||
        softwareFrame ||
        (role === 'mini' && transparentMini()) ||
        (main &&
          s.prefs.playerMaterial === 'transparent' &&
          ['win32', 'darwin'].includes(process.platform)),
      bounds = screen.getPrimaryDisplay().workArea
    const reading = desk ? restoreDesk(bounds, deskHeight(s.prefs)) : undefined
    const initial = mainBounds(s.prefs.windowSize, bounds)
    const placement = desk || (main && !s.prefs.rememberWindow) ? undefined : fit(role)
    const width = reading?.width ?? (main ? initial.width : Math.min(bounds.width, s.prefs.miniWidth)),
      height = reading ? reading.height + deskTools : main ? initial.height : 88
    const w = new BrowserWindow({
      hasShadow: !desk && s.prefs.shadow,
      maximizable: main,
      ...(main && process.platform === 'darwin'
        ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 14, y: 14 } }
        : {}),
      frame: false,
      show: false,
      width,
      height,
      icon,
      title: appTitle,
      minWidth: main ? Math.min(690, placement?.width ?? width) : role === 'mini' ? 340 : 1,
      maxWidth: role === 'mini' ? 640 : undefined,
      minHeight: main ? Math.min(490, placement?.height ?? height) : desk ? 1 : height,
      maxHeight: role === 'mini' ? height : undefined,
      transparent,
      backgroundColor: transparent ? '#00000000' : '#101927',
      skipTaskbar: desk,
      alwaysOnTop: windowPin(role, s.prefs),
      ...testWindowOptions,
      ...placement,
      ...(desk || (main && needsClientFrame()) ? { thickFrame: false } : {}),
      webPreferences: {
        partition: main ? undefined : displayPartition,
        ...playbackRendererOptions(main ? s : undefined, app.commandLine),
        preload: join(dir, '../preload/index.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        ...playerUI,
        // 即使 Chromium 已判定窗口被遮挡，隐藏的迷你渲染端仍须能确认首帧绘制。
        backgroundThrottling: role === 'mini' ? false : !main || s.prefs.backgroundThrottling
      }
    })
    // 分数 DPI 下初始原生边框可能超出存储边界，误差大于边缘舍入。显示或记录前校正一次。
    if (main && process.platform === 'win32' && s.prefs.rememberWindow && lib.bounds.main) {
      const saved = fit('main')
      const actual = w.getNormalBounds()
      if (saved && (Math.abs(actual.width - saved.width) > 2 || Math.abs(actual.height - saved.height) > 2))
        w.setBounds(saved)
    }
    windows.set(role, w)
    if (main && process.platform === 'win32') {
      const page = w.webContents
      const release = () => {
        shortcutCapture.delete(page)
      }
      w.on('blur', release)
      page.on('did-start-loading', release)
      page.on('render-process-gone', release)
      w.on('system-context-menu', (event) => {
        if (shortcutCapture.has(page)) event.preventDefault()
      })
    }
    if (!desk) followPlayerDesktop(w)
    let retryOpaque = false
    attachHintRegions(w, desk ? () => !!desktopDock?.dragging() : undefined)
    if (process.platform === 'win32' && !desk && !backgroundTest) {
      const sync = taskbarPlayback(
        w,
        root,
        () => s,
        () => isExiting() || (hasTray() && (main ? s.prefs.hideTaskbarIcon : s.prefs.miniSkipTaskbar)),
        (type) => void command({ type })
      )
      taskbarSync.add(sync)
      w.once('closed', () => taskbarSync.delete(sync))
    }
    w.webContents.on('did-start-navigation', (event) => {
      if (event.isMainFrame && !event.isSameDocument) resetSender(w)
    })
    if (role === 'main') recorder.attach(w.webContents)
    if (main) {
      alphaMainWindow = transparent
      playerPageVisible = false
      w.webContents.ipc.on('player-page', (event, visible: unknown, ...rest: unknown[]) => {
        if (
          rest.length ||
          typeof visible !== 'boolean' ||
          visible === playerPageVisible ||
          event.sender !== windows.get('main')?.webContents ||
          event.senderFrame !== w.webContents.mainFrame
        )
          return
        playerPageVisible = visible
        if (s.prefs.playerMaterial === 'follow') return
        material()
        broadcast('state', s)
      })
      desktopSettings.attach(w, transparent)
      if (process.platform === 'win32') resizeBacking(w, () => !s.materialActive)
      // 禁用后台节流时音频持续运行，仅凭 document.hidden 无法判断频谱何时停绘。
      const visibility = () => w.webContents.send('main-visible', w.isVisible() && !w.isMinimized())
      w.on('hide', visibility)
      w.on('show', visibility)
      w.on('minimize', visibility)
      w.on('restore', visibility)
      w.webContents.on('did-finish-load', visibility)
    }
    if (role === 'mini') miniBorder(w)
    if (role === 'mini')
      miniDock = dock(
        w,
        () => s.prefs,
        (b, a) => {
          lib.bounds.mini = b
          Object.assign(s.prefs, a)
          refresh()
        },
        {
          transparent,
          fallback: miniWorkArea,
          active: () => !isExiting() && s.mini && !!switching,
          failed: () => {
            if (isExiting() || !s.mini || w.isDestroyed()) return
            if (transparent) retryOpaque = miniSurfaceFailed = true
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
      mainRecovery = watchMainWindow(w, {
        normal: () =>
          !isExiting() &&
          !w.isDestroyed() &&
          !w.isMinimized() &&
          !desktopSettings.isFullscreen(w) &&
          !desktopSettings.isMaximized(w),
        active: () => !isExiting() && !s.mini,
        interrupt: () => switching?.interrupt(s.mini),
        save: (bounds) => {
          lib.bounds.main = bounds
          lib.later('bounds')
        }
      })
      const displayMaximized = (maximized: boolean) => {
        s.maximized = maximized
        if (!isExiting()) sendState(w)
      }
      w.on('maximize', () => displayMaximized(true))
      w.on('unmaximize', () => displayMaximized(false))
    }
    if (desk) {
      desktopDock = desktopWindow(
        w,
        () => windows.get('main'),
        () => s.prefs,
        () => lib.bounds.desktop,
        (b) => {
          lib.bounds.desktop = b
          lib.later()
        },
        () => !isExiting() && s.desktop && !(s.prefs.hideDeskVideo && active(s)?.video)
      )
    }
    if (main)
      floatingVideo = videoPip(w, () => (active(s)?.video ? s.session : undefined), syncThrottling, {
        prefs: () => s.prefs,
        read: () => lib.bounds.pip,
        write: (placement) => {
          if (placement) lib.bounds.pip = placement
          else delete lib.bounds.pip
          lib.later()
        }
      })
    else w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    w.webContents.on('will-navigate', (e) => e.preventDefault())
    w.webContents.on('will-attach-webview', (e) => e.preventDefault())
    if (main) {
      w.webContents.on('did-start-navigation', (event) => {
        if (event.isMainFrame && !event.isSameDocument) disconnectDecisions()
      })
      w.webContents.on('render-process-gone', disconnectDecisions)
      w.on('closed', () => {
        if (windows.get(role) === w) disconnectDecisions()
      })
    }
    w.on('close', (e) => {
      if (isExiting() || windows.get(role) !== w) return
      e.preventDefault()
      if (main) void closeMain()
      else toggleWindow(role)
    })
    w.on('closed', () => {
      if (windows.get(role) !== w) return
      windows.delete(role)
      if (main) {
        mainRecovery = undefined
        floatingVideo = undefined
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
      // ready-to-show 时 React 可能尚未收到状态，只有透明空页。迷你条至少绘制一帧后才交接。
      const failed = () => {
        if (!isExiting() && !w.isDestroyed()) w.destroy()
      }
      let opener = backgroundTest ? undefined : currentForeground()
      const deadline = setTimeout(failed, 10000)
      w.once('closed', () => clearTimeout(deadline))
      w.webContents.once('render-process-gone', failed)
      w.webContents.ipc.on('mini-ready', (event, ...args: unknown[]) => {
        if (
          windows.get(role) !== w ||
          args.length ||
          event.senderFrame !== w.webContents.mainFrame ||
          switching ||
          !miniDock ||
          isExiting()
        )
          return
        clearTimeout(deadline)
        const player = windows.get('main')
        if (!player || player.isDestroyed()) return failed()
        switching = playerSwitch(player, w, miniDock.shift, transparent)
        if (s.mini) {
          const activate =
            !passiveRetry && !miniLocked() && (opener === undefined || opener === currentForeground())
          switching.switchTo(true, s.prefs.reduce, activate)
        }
        opener = undefined
        w.webContents.setBackgroundThrottling(true)
      })
      void w.loadURL(base + '#mini').catch(failed)
      return w
    }
    if (main)
      w.webContents.on('render-process-gone', () => {
        if (windows.get('main') === w) stopPlayback()
      })
    const startupForeground = main && !backgroundTest ? currentForeground() : undefined
    function presentLoadedWindow() {
      w.removeListener('ready-to-show', presentLoadedWindow)
      w.webContents.removeListener('did-finish-load', presentLoadedWindow)
      if (isExiting() || w.isDestroyed() || windows.get(role) !== w) return
      if (desk && process.platform === 'darwin')
        w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
      if (main)
        acknowledge(w, (updated) => {
          // 启动后立即发起的检查优先于重启通知。
          if (s.updateFeedback) return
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
          : s.desktop && !desktopPaused() && !(s.prefs.hideDeskVideo && active(s)?.video)
      ) {
        const switchedAway = startupForeground !== undefined && startupForeground !== currentForeground()
        present(w, desk || switchedAway ? 'inactive' : 'normal')
      }
    }
    w.once('ready-to-show', presentLoadedWindow)
    // Wayland 合成器可能等表面映射后才回调帧，无论哪一事件先到，托盘与迷你模式均执行相同启动检查。
    const ozone = app.commandLine.getSwitchValue('ozone-platform')
    if (
      process.platform === 'linux' &&
      (ozone === 'wayland' || (ozone !== 'x11' && process.env.XDG_SESSION_TYPE === 'wayland'))
    )
      w.webContents.once('did-finish-load', presentLoadedWindow)
    void w.loadURL(base + '#' + role)
    return w
  }
  function toggleWindow(role: 'mini' | 'desktop') {
    // 已有 BrowserWindow 无法切换透明与不透明合成，须在主播放器仍掌控时重建。
    if (role === 'mini' && !s.mini && miniDock && miniDock.transparent !== transparentMini())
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
      mainRecovery?.hide()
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
  const islandMemory = new IslandMemory(
    lib.bounds.island,
    (data) => {
      lib.bounds.island = data
      lib.later()
    },
    (status) => {
      s.islandPosition = status
      if (!isExiting()) {
        broadcast('state', s)
        island?.layout()
      }
    }
  )
  s.islandPosition = islandMemory.status
  lib.onSaveResult = (ok) => islandMemory.saved(ok)
  function sync() {
    const desk = windows.get('desktop')
    if (desk && s.desktop && !desktopPaused() && !desk.isDestroyed()) {
      if (s.prefs.hideDeskVideo && active(s)?.video) desk.hide()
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
        miniDock?.reset(fit('mini'))
      }
  }
  function applySettings(changed: WindowEffects) {
    if (changed.miniInteraction) applyMiniInteraction()
    if (changed.pip) floatingVideo?.settings()
    if (changed.desktop) desktopSettings.sync()
    if (changed.resize) {
      const main = windows.get('main')
      if (main && !main.isDestroyed() && !desktopSettings.isFullscreen(main)) {
        if (desktopSettings.isMaximized(main)) desktopSettings.unmaximize(main)
        const current = main.getNormalBounds()
        const area = screen.getDisplayMatching(current).workArea
        mainRecovery?.manual()
        main.setBounds(mainBounds(s.prefs.windowSize, area, current))
        mainRecovery?.remember()
        lib.bounds.main = main.getNormalBounds()
      }
    }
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
          ? floatingVideo?.prepare(c.id, c.session, c.aspect)
          : floatingVideo?.control(c)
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
      case 'island':
        if (c.type === 'islandPosition' && (island || c.action !== 'find')) {
          if (island) island.setting(c.action)
          else {
            islandMemory.setting(c.action)
            if (!islandMemory.remember) islandMemory.close()
          }
          return ''
        }
        if (island) {
          island.close()
          return ''
        }
        island = musicIsland({
          visit: visitCredit,
          memory: islandMemory,
          home: () =>
            main.isDestroyed()
              ? screen.getPrimaryDisplay()
              : screen.getDisplayMatching(main.isMinimized() ? main.getNormalBounds() : main.getBounds()),
          url: base,
          preload: join(dir, '../preload/island.cjs'),
          lookup: (song, online, preferred, signal, onLocalCover) =>
            mediaLyrics(song, lib.data, online, preferred, signal, { search, lyrics }, onLocalCover),
          state: () => s,
          send: command,
          closed: () => {
            island = undefined
            s.island = false
            if (!isExiting()) refresh()
          }
        })
        if (c.type === 'islandPosition') island.setting('find')
        s.island = true
        break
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
      case 'wallpaperMode': {
        if (s.windowing?.wallpaper === 'unsupported') return ''
        if (!s.wallpaperEnabled) {
          const en = s.prefs.language === 'en'
          const result = await ask({
            kind: 'settings',
            title: en ? 'Enable live wallpaper?' : '开启动态壁纸？',
            description: en
              ? 'The current track and lyrics will appear behind desktop icons, including after restart. This may use more power. Turn it off from the tray or Desktop settings.'
              : '当前歌曲和歌词会显示在桌面图标下方，重启后自动恢复。动态效果会增加耗电，可随时从托盘或桌面设置关闭。',
            confirm: en ? 'Enable' : '开启壁纸'
          })
          if (result !== 'confirm' || isExiting()) return ''
          s.wallpaperEnabled = true
        } else s.wallpaperEnabled = false
        desktopSettings.sync()
        trayActions()
        break
      }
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
    needsMotion: () => !!floatingVideo?.active() || (!!island && s.playing),
    broadcast(channel: string, value: unknown) {
      desktopSettings.broadcast(channel, value)
      island?.broadcast(channel, value)
    },
    close() {
      floatingVideo?.flush()
      disconnectDecisions()
      desktopSettings.dispose()
      pointerLock.stop()
      island?.close()
      switching?.finish(s.mini)
      trayControl.dispose()
    }
  }
}
