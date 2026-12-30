import type { BrowserWindow } from 'electron'
import type { MiniPanel } from '../../core/mini'
import { active, type Command, type State } from '../../shared/model'
import { creditAt, type VisitCredit } from '../../shared/trackCredits'
import { miniActions } from '../../shared/miniActions'
import type { DesktopSettings } from './desktopSettings'
import type { bindMainPlayer } from './playerMainWindow'
import { canPublishWindow } from './windowOwnership'

type Binding = ReturnType<typeof bindMainPlayer>
type Actions = {
  s: State
  mainWindow: () => BrowserWindow | undefined
  binding: () => {
    toggleWallpaper: Binding['toggleWallpaper']
    floatingVideo: Pick<Binding['floatingVideo'], 'prepare' | 'control'>
  } | undefined
  desktopSettings: Pick<DesktopSettings, 'fullscreen' | 'minimize' | 'toggleMaximize'>
  pointerLock: { stop: () => void; start: (w: BrowserWindow) => boolean }
  panel: (value: MiniPanel | null, count?: number) => void
  isExiting: () => boolean
  bring: () => void
  refresh: () => void
  trayActions: () => void
  command: (c: Command) => Promise<string>
}

export function createPlayerWindowActions({
  s, mainWindow, binding, desktopSettings, pointerLock, panel, isExiting, bring, refresh, trayActions, command
}: Actions) {
  const current = (main: BrowserWindow) =>
    canPublishWindow(mainWindow(), main, isExiting()) && !main.webContents.isDestroyed()

  // 唤起主窗口会触发焦点和迷你模式切换。署名与工具只能交给原实例，不能沿用新的播放会话。
  function reveal(main: BrowserWindow, channel: 'track-credit' | 'track-tool', target: unknown, session?: number) {
    if (!current(main)) return
    bring()
    if (current(main) && (session === undefined || session === s.session))
      main.webContents.send(channel, target)
  }
  const visitCredit: VisitCredit = (target) => {
    const main = mainWindow()
    if (main) reveal(main, 'track-credit', target, s.session)
  }
  async function handle(c: Command, main: BrowserWindow): Promise<string> {
    if (!main || !current(main)) return '不可用'
    switch (c.type) {
      case 'videoPip': {
        const video = binding()?.floatingVideo
        const ok = c.action === 'prepare' ? video?.prepare(c.id, c.session, c.aspect) : video?.control(c)
        return ok ? '' : 'Video window unavailable'
      }
      case 'miniMenu':
        if (s.mini) panel(c.panel, s.queue.length)
        return ''
      case 'trackCredit': {
        if (c.session !== s.session) return '不可用'
        const track = c.entry
          ? s.mini && s.queue.some((row) => row.key === c.entry && row.id === c.id) && s.tracks[c.id]
          : active(s)
        if (!track || track.id !== c.id) return '不可用'
        const target = creditAt(track, c.slot)
        if (!target) return '不可用'
        reveal(main, 'track-credit', target, c.session)
        return ''
      }
      case 'miniAction': {
        if (!s.mini) return '不可用'
        if (c.action === 'quit') return command({ type: 'quit' })
        if (c.action === 'movie') {
          panel(null)
          reveal(main, 'track-tool', 'settings:lyrics:movie')
          return ''
        }
        const track = active(s)
        if (c.action === 'sleepTimer' ? !s.tools : !miniActions(track, s.prefs.style)[c.action]) return '不可用'
        if (c.action === 'download') return command({ type: 'download', id: track.id })
        reveal(main, 'track-tool', c.action, s.session)
        return ''
      }
      case 'musicAccounts':
        reveal(main, 'track-tool', 'settings:sources')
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
        const owner = binding()
        if (!owner || !await owner.toggleWallpaper() || !current(main) || owner !== binding()) return ''
        trayActions()
        if (current(main) && owner === binding()) refresh()
        return ''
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
  }
  return { handle, visitCredit }
}
