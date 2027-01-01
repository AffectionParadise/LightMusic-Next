import { jobProgress } from '../../shared/downloadCenter'
import { privateMode } from '../../shared/playHistory'
import { app, type BrowserWindow, Menu, Tray } from 'electron'
import { join } from 'node:path'
import type { PlaybackTools } from '../playback/playbackTools'
import { active, type Command, type State } from '../../shared/model'
import { dockItems } from './desktopCapabilities'
import { windowTheme } from './windowTheme'
import { sceneSource } from '../../shared/sceneSource'
import { backgroundTest } from './testWindow'
import { trayPanel } from './trayPanel'
import { systemTrayMenu } from './systemTrayMenu'
import type { TrayAction, TrayView } from '../../shared/tray'
import { creditAt, creditLabels, type VisitCredit } from '../../shared/trackCredits'

export function createPlayerTray({
  root,
  base,
  dir,
  tools,
  command,
  icon,
  appTitle,
  s,
  bring,
  visitCredit,
  main
}: {
  root: string
  base: string
  dir: string
  tools: PlaybackTools
  command: (c: Command, fromDownload?: boolean) => Promise<string>
  icon: Electron.NativeImage
  appTitle: string
  s: State
  bring: () => void
  visitCredit: VisitCredit
  main: () => BrowserWindow | undefined
}) {
  let trayMenu: ReturnType<typeof trayPanel> | undefined
  let tray: Tray | undefined
  let dockSignature = ''
  function refreshDock() {
    if (backgroundTest || !app.dock) return
    const track = privateMode(s) || s.privateTrack ? undefined : active(s)
    const state = {
      name: track ? [track.title, track.artist].filter(Boolean).join(' · ') : '',
      playing: s.playing,
      mode: s.prefs.mode,
      en: s.prefs.language === 'en',
      available: !!(s.queue.length || s.lists[0]?.ids.length)
    }
    const signature = JSON.stringify(state)
    if (signature === dockSignature) return
    const items = dockItems(
      state,
      (action) => trayCommand(action),
      (mode) => void command({ type: 'settings', patch: { mode } })
    )
    app.dock.setMenu(Menu.buildFromTemplate(items))
    dockSignature = signature
  }
  function traySnapshot(): TrayView {
    const stats = jobProgress(s.jobs)
    const { prefs: p } = s
    const t = active(s)
    const theme = windowTheme(s)
    return {
      track: t && {
        id: t.id,
        title: t.title,
        artist: t.artist,
        cover: t.cover,
        session: s.session,
        by: creditLabels(t)
      },
      sleep: tools.sleep.plan.sleepId ? tools.sleep.plan : undefined,
      downloadActive: stats.active + stats.waiting,
      downloadPaused: stats.paused,
      upcoming: s.tracks[s.queue.find((e) => e.key === s.queueView?.next)?.id ?? '']?.title,
      playing: s.playing,
      volume: t?.video && p.separateVideoVolume ? p.videoVolume : p.volume,
      mute: p.mute,
      available: !!(s.queue.length || s.lists[0]?.ids.length),
      liked: !!t && !!s.lists.find((l) => l.id === 'liked')?.ids.includes(t.id),
      island: !!s.island,
      wallpaperMode: s.windowing?.wallpaper === 'unsupported' ? undefined : s.wallpaperEnabled,
      desktop: s.desktop,
      corners: p.corners,
      uiFont: p.uiFont,
      tooltipDelay: p.tooltipDelay,
      cardMaterial: p.cardMaterial,
      cardTint: p.cardTint,
      locked: p.lock,
      miniLocked: s.mini && !!tray && !tray.isDestroyed() && p.miniClickThrough,
      mainClickThrough: s.mainClickThrough,
      mainTop: s.windowing?.wayland ? undefined : p.mainTop,
      mini: s.mini,
      en: p.language === 'en',
      reduce: p.reduce,
      dialog: s.materialActive ? undefined : sceneSource(s, theme, 'dialog', t?.cover),
      background: theme.background,
      foreground: theme.colors.textPrimary,
      accent: theme.colors.accent
    }
  }
  function trayCommand(action: TrayAction, value?: number) {
    if (action === 'mainTop') {
      if (!s.windowing?.wayland) void command({ type: 'settings', patch: { mainTop: !s.prefs.mainTop } })
      return
    }
    if (action === 'credit') {
      const track = active(s)
      const target = track && value !== undefined && value >= 0 && creditAt(track, value)
      if (target) visitCredit(target)
      return
    }
    if (action === 'miniUnlock') {
      void command({ type: 'settings', patch: { miniClickThrough: false } })
      return
    }
    if (action === 'sleepExtend' || action === 'sleepCancel') {
      if (!value || value !== tools.sleep.plan.sleepId || !Number.isSafeInteger(value)) return
      void command({
        type: 'playbackTools',
        session: s.session,
        action: 'sleep',
        value: 0,
        label: action === 'sleepExtend' ? 'extend' : undefined,
        sleep: { id: value }
      })
      return
    }
    if (action === 'pauseDownloads' || action === 'resumeDownloads') {
      void command({ type: 'downloadCenter', operation: action === 'pauseDownloads' ? 'pause' : 'resume' })
      return
    }
    if (action === 'queue') {
      bring()
      main()?.webContents.send('track-tool', 'queue')
      return
    }
    if (action === 'wallpaperMode') {
      if (!s.wallpaperEnabled) bring()
      void command({ type: 'wallpaperMode' })
      return
    }
    if (action === 'mute') {
      void command({ type: 'settings', patch: { mute: !s.prefs.mute } })
      return
    }
    if (action === 'volume') {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1) {
        const target = active(s)?.video && s.prefs.separateVideoVolume ? 'videoVolume' : 'volume'
        void command({ type: 'settings', patch: { [target]: value, mute: false } })
      }
      return
    }
    if (action === 'musicAccounts') return void command({ type: 'musicAccounts' })
    if (action === 'settings') {
      bring()
      main()?.webContents.send('track-tool', 'settings')
    } else if (action === 'lock') {
      void command({ type: 'settings', patch: { lock: !s.prefs.lock } })
    } else if (action === 'like') {
      const t = active(s)
      if (t) void command({ type: 'like', ids: [t.id] })
    } else if (action !== 'dismiss' && action !== 'ready') void command({ type: action })
  }
  function nativeTrayMenu() {
    return systemTrayMenu(traySnapshot, trayCommand)
  }
  function createTray() {
    // 跳过任务栏按钮不会阻止系统通知区域出现图标。只有验收托盘功能的后台实例才注册。
    if (backgroundTest && process.env.LIGHTMUSIC_TEST_TRAY !== 'native') return
    try {
      const trayIcon =
        process.platform === 'win32'
          ? join(root, 'logo.ico')
          : icon.resize({ width: process.platform === 'darwin' ? 18 : 32, quality: 'best' })
      tray = new Tray(trayIcon)
      if (process.platform !== 'win32') tray.on('click', bring)
      tray.on('double-click', bring)
    } catch {
      tray = undefined
    }
  }
  function trayActions() {
    if (!tray) return
    tray.setToolTip(appTitle)
    if (process.platform !== 'win32') tray.setContextMenu(nativeTrayMenu())
    else if (!trayMenu) {
      trayMenu = trayPanel(
        tray,
        base + '#tray',
        join(dir, '../preload/index.cjs'),
        traySnapshot,
        trayCommand,
        () => tray?.popUpContextMenu(nativeTrayMenu())
      )
    }
  }

  return {
    createTray,
    trayActions,
    refreshDock,
    available: () => !!tray && !tray.isDestroyed(),
    refresh: () => trayMenu?.refresh(),
    dispose() {
      trayMenu?.dispose()
      trayMenu = undefined
      if (tray && !tray.isDestroyed()) tray.destroy()
      tray = undefined
    }
  }
}
