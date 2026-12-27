import { displayPartition, playerUI } from './displaySession'
import { setFloatingPin } from './floatingLayers'
import { nativeWayland } from './desktopCapabilities'
import { app, BrowserWindow, screen, type Rectangle } from 'electron'
import { active, empty, type State, type Prefs, type Clock } from '../../shared/model'
import { graphicsDefaults } from '../../shared/graphics'
import {
  displayKey,
  fitZoom,
  selectDisplay,
  type Windowing,
  type DesktopDisplay
} from '../../shared/desktop'
import { backgroundTest, present, testWindowOptions } from './testWindow'
import { placeOnDesktop } from './wallpaperLayer'
import { mainCorners, needsClientFrame } from './mainCorners'
import { captureFrame } from './windowRegion'

const mac = process.platform === 'darwin'
const win = process.platform === 'win32'
const stageKeys: (keyof Prefs)[] = [
  ...(Object.keys(graphicsDefaults) as (keyof typeof graphicsDefaults)[]),
  'language',
  'theme',
  'uiFont',
  'lyricFont',
  'style',
  'speed',
  'offset',
  'foliaProfiles',
  'foliaDisplay',
  'foliaColor',
  'tuneCharacter',
  'tuneScene',
  'tuneKeywordColors',
  'tuneKeywords',
  'reduce',
  'powerSave',
  'readable',
  'blur',
  'shade',
  'appearanceMode',
  'followOS',
  'blendCover',
  'coverAccent',
  'translation',
  'romaji',
  'furigana',
  'wallpaperStyle',
  'wallpaperShade',
  'wallpaperIdle'
]
// Allowlist the current stage, excluding file paths, source URLs, history and network settings.
export function stageState(s: State) {
  const stage = empty()
  const song = active(s)
  if (song) {
    const { title, artist, album, duration, format, cover, video } = song
    stage.current = 'stage'
    const id = 'song-' + s.session
    stage.tracks[id] = { id, title, artist, album, duration, format, cover, video }
    stage.queue = [{ id, key: 'stage' }]
  }
  for (const key of stageKeys) Reflect.set(stage.prefs, key, s.prefs[key])
  const { session, time, duration, playing, lines, scenes, dark, wallpaper, lyricGraphic } = s
  const themes = s.themes.filter((t) => t.id === s.prefs.theme)
  return Object.assign(stage, {
    session,
    time,
    duration,
    playing,
    lines,
    scenes,
    dark,
    wallpaper,
    lyricGraphic,
    themes
  })
}

type Source = {
  state: () => State
  main: () => BrowserWindow | undefined
  tray: () => boolean
  notify: () => void
  url: string
  preload: string
}

export class DesktopSettings {
  private stage?: BrowserWindow
  private layerCheck?: () => boolean
  private watchdog?: NodeJS.Timeout
  private timer?: NodeJS.Timeout
  private dockHidden = false
  private status: Windowing['wallpaper'] = 'off'
  private target = ''
  private sentStyle?: Pick<Prefs, 'style' | 'wallpaperStyle'>
  private started = false
  private ready = false
  private unsupported = false
  private appliedZoom = 100
  private hiddenTaskbar = false
  private nativeButtons?: boolean
  private syncCorners?: () => void
  private customFrame?: {
    win: BrowserWindow
    fullscreen: boolean
    normal: Rectangle
    beforeMax?: () => boolean
    beforeFull?: () => boolean
  }
  constructor(private source: Source) {}

  start() {
    this.started = true
    const backend = app.commandLine.getSwitchValue('ozone-platform')
    this.unsupported =
      !win &&
      !mac &&
      (process.platform !== 'linux' ||
        backend === 'wayland' ||
        !process.env.DISPLAY ||
        (backend !== 'x11' &&
          (process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY)))
    if (this.unsupported) this.status = 'unsupported'
    screen.on('display-added', this.schedule)
    screen.on('display-removed', this.schedule)
    screen.on('display-metrics-changed', this.schedule)
    this.sync()
  }
  attach(w: BrowserWindow, transparent: boolean) {
    // Windows client-only frames emit full-screen events even when Electron
    // reports isFullScreen() as false. Use the same state for F11 and clipping.
    if (win && (transparent || needsClientFrame())) {
      const customFrame = { win: w, fullscreen: false, normal: w.getBounds() }
      this.customFrame = customFrame
      w.on('enter-full-screen', () => {
        customFrame.fullscreen = true
      })
      w.on('leave-full-screen', () => {
        customFrame.fullscreen = false
      })
      w.once('closed', () => {
        if (this.customFrame === customFrame) this.customFrame = undefined
      })
    }
    this.syncCorners = mainCorners(
      w,
      transparent,
      () => this.isFullscreen(w) || this.isMaximized(w),
      () => this.source.state().prefs.mainCornerCompatibility
    )
    w.on('move', this.schedule)
    w.on('resize', this.schedule)
    // Restoring to the same bounds need not emit a resize event.
    w.on('restore', this.schedule)
    w.on('show', this.schedule)
    w.on('enter-full-screen', this.schedule)
    w.on('leave-full-screen', this.schedule)
    w.on('minimize', () => {
      if (this.shouldHide()) w.hide()
    })
    w.webContents.on('did-finish-load', () => {
      this.appliedZoom = Math.round(w.webContents.getZoomFactor() * 100)
      this.sync()
    })
  }
  private schedule = () => {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.sync(), 110)
  }
  private shouldHide() {
    const p = this.source.state().prefs
    return this.source.tray() && (p.minimizeToTray || (!mac && p.hideTaskbarIcon))
  }
  minimize(w: BrowserWindow) {
    if (this.shouldHide()) w.hide()
    else w.minimize()
  }
  isFullscreen(w: BrowserWindow) {
    return (
      (this.customFrame?.win === w && this.customFrame.fullscreen) ||
      w.isFullScreen() ||
      (mac && w.isSimpleFullScreen())
    )
  }
  isMaximized(w: BrowserWindow) {
    // Windows may round a client-only frame one DIP beyond the work area.
    // Electron emits maximize but then returns false from isMaximized().
    return w.isMaximized() || (this.customFrame?.win === w && !!this.source.state().maximized)
  }
  unmaximize(w: BrowserWindow) {
    if (this.customFrame?.win !== w) return w.unmaximize()
    const restore = this.customFrame.beforeMax
    this.customFrame.beforeMax = undefined
    if (w.isMaximized()) w.unmaximize()
    // After maximize → F11 → F11 the event can fire without actually
    // restoring the HWND. Use the last normal bounds if the display changed.
    if (!restore?.() && (w.isMaximized() || this.source.state().maximized))
      w.setBounds(this.customFrame.normal)
    this.source.state().maximized = false
    this.source.notify()
  }
  toggleMaximize(w: BrowserWindow) {
    if (this.isMaximized(w)) return this.unmaximize(w)
    if (this.customFrame?.win === w && !this.isFullscreen(w)) {
      this.customFrame.normal = w.getBounds()
      this.customFrame.beforeMax = captureFrame(w)
    }
    w.maximize()
  }
  fullscreen(w: BrowserWindow) {
    if (mac && w.isSimpleFullScreen()) w.setSimpleFullScreen(false)
    else if (this.isFullscreen(w)) {
      w.setFullScreen(false)
      if (this.customFrame?.win === w) {
        this.customFrame.beforeFull?.()
        this.customFrame.beforeFull = undefined
      }
    } else if (mac && !this.source.state().prefs.nativeMacFullscreen) w.setSimpleFullScreen(true)
    else {
      if (this.customFrame?.win === w && !this.isMaximized(w)) this.customFrame.beforeFull = captureFrame(w)
      w.setFullScreen(true)
    }
    this.schedule()
  }
  sync() {
    const w = this.source.main()
    if (!this.started || !w || w.isDestroyed()) return
    const s = this.source.state(),
      p = s.prefs,
      tray = this.source.tray()
    if (this.customFrame?.win === w && !w.isMinimized() && !this.isFullscreen(w) && !this.isMaximized(w))
      this.customFrame.normal = w.getBounds()
    const [width, height] = w.getContentSize()
    // Windows reports a 0 × 0 client area while minimized. Ignore transient sizes
    // without suspending tray, screen and wallpaper updates.
    const zoom = !w.isMinimized() && width > 0 && height > 0 ? fitZoom(p, width, height) : this.appliedZoom
    if (zoom !== this.appliedZoom) {
      w.webContents.setZoomFactor(zoom / 100)
      this.appliedZoom = zoom
    }
    this.syncCorners?.()
    const skip = tray && p.hideTaskbarIcon
    const wayland = nativeWayland(process.platform,app.commandLine.getSwitchValue('ozone-platform'),process.env)
    if (!wayland && !this.isFullscreen(w) && !backgroundTest && w.isAlwaysOnTop() !== p.mainTop)
      setFloatingPin(w,p.mainTop)
    if (!mac && !backgroundTest && skip !== this.hiddenTaskbar) {
      w.setSkipTaskbar(skip)
      this.hiddenTaskbar = skip
    }
    if (mac && this.nativeButtons !== p.nativeMacTrafficLights) {
      w.setWindowButtonVisibility(p.nativeMacTrafficLights)
      this.nativeButtons = p.nativeMacTrafficLights
    }
    const primary = screen.getPrimaryDisplay().id
    const displays = screen.getAllDisplays().map((d) => ({
      id: d.id,
      label: d.label,
      bounds: d.bounds,
      primary: d.id === primary,
      scale: d.scaleFactor
    }))
    if (!displays.length) return
    const { display, fallback } = selectDisplay(
      displays,
      p.wallpaperDisplay,
      win ? screen.getDisplayMatching(w.getBounds()).id : primary
    )
    const selected = displayKey(display)
    const fullscreen = this.isFullscreen(w)
    const previous = JSON.stringify(s.windowing)
    s.windowing = {
      platform: process.platform,
      wayland,
      fullscreen,
      zoom,
      tray,
      displays,
      selected,
      fallback,
      wallpaper: this.status
    }
    if (!this.unsupported) {
      const target = selected + '@' + display.scale
      if (!s.wallpaperEnabled) this.stopLayer()
      else if (target !== this.target) {
        this.stopLayer()
        this.target = target
        this.status = 'starting'
        void this.launch(display)
      } else this.visibility()
    }
    s.windowing.wallpaper = this.status
    if (JSON.stringify(s.windowing) !== previous) this.source.notify()
  }

  private async launch(d: DesktopDisplay) {
    let w: BrowserWindow | undefined
    try {
      const b = d.bounds
      const stage = new BrowserWindow({
        ...b,
        show: false,
        frame: false,
        // A frameless HWND otherwise retains resize insets when WorkerW sizes the outer rect.
        thickFrame: false,
        focusable: false,
        skipTaskbar: true,
        fullscreenable: false,
        movable: false,
        resizable: false,
        hasShadow: false,
        backgroundColor: '#10151f',
        ...(process.platform === 'linux' ? { type: 'desktop' } : {}),
        ...testWindowOptions,
        webPreferences: {
          ...playerUI,
          partition: displayPartition,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false,
          preload: this.source.preload
        }
      })
      this.stage = w = stage
      stage.setIgnoreMouseEvents(true)
      stage.setBounds(b)
      const web = stage.webContents
      web.setWindowOpenHandler(() => ({ action: 'deny' }))
      web.on('will-navigate', (e) => e.preventDefault())
      web.on('will-attach-webview', (e) => e.preventDefault())
      const fail = () => {
        if (this.stage === stage) this.fail()
      }
      web.once('render-process-gone', fail)
      stage.once('closed', fail)
      this.watchdog = setTimeout(fail, 15000)
      web.ipc.on('wallpaper-ready', (e) => {
        if (this.stage !== stage || e.senderFrame !== web.mainFrame || web.getURL() !== this.source.url)
          return
        this.ready = true
        this.push()
        if (this.status !== 'starting') return
        // Attach before first show. No desktop shell changes during isolated tests.
        const placed = backgroundTest ? Promise.resolve(undefined) : placeOnDesktop(stage, b)
        void placed
          .then((check) => {
            if (this.stage !== stage) return
            this.layerCheck = check
            clearTimeout(this.watchdog)
            this.status = 'active'
            this.visibility()
            if (this.stage !== stage) return
            this.publish()
            if (check)
              this.watchdog = setInterval(() => {
                if (this.stage === stage && !this.layerCheck?.()) this.fail()
              }, 3000)
          })
          .catch(fail)
      })
      await stage.loadURL(this.source.url)
    } catch {
      if (!w || this.stage === w) this.fail()
    }
  }
  private publish() {
    const s = this.source.state()
    if (s.windowing) s.windowing.wallpaper = this.status
    this.source.notify()
  }
  private visibility(update = false) {
    if (!this.stage || !this.ready || this.status === 'starting' || this.stage.isDestroyed()) return
    const s = this.source.state()
    const hide = !s.playing && s.prefs.wallpaperIdle === 'hide'
    const styleChanged =
      this.sentStyle?.style !== s.prefs.style || this.sentStyle?.wallpaperStyle !== s.prefs.wallpaperStyle
    // Keep style changes current even during idle hiding. Queue a fresh snapshot
    // before showing the window again, without forwarding hidden playback ticks.
    if (styleChanged || hide !== (this.status === 'hidden') || (update && !hide)) this.push()
    if (hide && this.status !== 'hidden') {
      this.stage.webContents.setBackgroundThrottling(true)
      this.stage.hide()
    } else if (!hide && !this.stage.isVisible()) {
      this.stage.webContents.setBackgroundThrottling(false)
      present(this.stage, 'inactive')
      if (this.layerCheck && !this.layerCheck()) return this.fail()
    }
    this.status = hide ? 'hidden' : 'active'
    this.dock(!hide && s.prefs.wallpaperMacDock && this.source.tray())
  }
  private dock(hide: boolean) {
    if (!mac || backgroundTest || !app.dock) return
    if (hide && !this.dockHidden && app.dock.isVisible()) {
      this.dockHidden = true
      app.dock.hide()
    } else if (!hide && this.dockHidden) {
      this.dockHidden = false
      void app.dock.show().catch(() => {})
    }
  }
  private push() {
    if (!this.ready || !this.stage || this.stage.isDestroyed()) return
    const state = stageState(this.source.state())
    const { style, wallpaperStyle } = state.prefs
    this.sentStyle = { style, wallpaperStyle }
    this.stage.webContents.send('state', state)
  }
  broadcast(channel: string, value: unknown) {
    if (!this.stage || !this.ready || this.stage.isDestroyed()) return
    if (channel === 'state') {
      if (this.status === 'starting') this.push()
      else this.visibility(true)
      const s = this.source.state()
      if (s.windowing) s.windowing.wallpaper = this.status
    } else if (
      channel === 'clock' &&
      this.status === 'active' &&
      (value as Clock).session === this.source.state().session
    )
      this.stage.webContents.send('clock', value)
  }
  private fail() {
    this.stopLayer()
    this.status = 'error'
    this.source.state().wallpaperEnabled = false
    this.publish()
  }
  private stopLayer() {
    if (this.status === 'off' || this.status === 'unsupported' || this.status === 'error') return
    clearTimeout(this.watchdog)
    this.dock(false)
    this.target = ''
    this.status = 'off'
    const w = this.stage
    this.stage = undefined
    this.ready = false
    this.sentStyle = undefined
    this.layerCheck = undefined
    if (w && !w.isDestroyed()) w.destroy()
  }
  dispose() {
    this.started = false
    clearTimeout(this.timer)
    screen.off('display-added', this.schedule)
    screen.off('display-removed', this.schedule)
    screen.off('display-metrics-changed', this.schedule)
    this.stopLayer()
  }
}
