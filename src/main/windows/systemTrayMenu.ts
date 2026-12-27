import { Menu, type MenuItemConstructorOptions } from 'electron'
import type { TrayAction, TrayView } from '../../shared/tray'
import { canExtend, timerLabel } from '../../core/sleepClock'

// Keep system menu navigation and accessibility on macOS/Linux and in the
// Windows fallback. Resolve state when the menu opens, not on playback ticks.
export function systemTrayMenu(
  snapshot: () => TrayView,
  run: (action: TrayAction, value?: number) => void
) {
  const initial = snapshot()
  let timerId: number | undefined
  const t = (zh: string, en: string) => (initial.en ? en : zh)
  const item = (action: TrayAction, label: string, checked?: boolean): MenuItemConstructorOptions => ({
    id: action,
    label,
    ...(checked === undefined ? {} : { type: 'checkbox', checked }),
    click: () => run(action)
  })
  const menu = Menu.buildFromTemplate([
    item('main', t('打开 LightMusic', 'Open LightMusic')),
    { ...item('mainTop', t('主窗口置顶','Pin main window'), !!initial.mainTop), enabled:initial.mainTop !== undefined },
    { type: 'separator' },
    item('toggle', t('播放 / 暂停', 'Play / Pause')),
    item('previous', t('上一首', 'Previous')),
    item('next', t('下一首', 'Next')),
    item('like', t('收藏', 'Like'), initial.liked),
    item('queue', t('播放队列', 'Play queue')),
    {
      id: 'sleepTimer',
      label: t('定时停止', 'Sleep timer'),
      visible: !!initial.sleep,
      submenu: [
        { id: 'sleepExtend', label: t('+5 分钟', '+5 min'), click: () => run('sleepExtend', timerId) },
        { label: t('取消定时', 'Cancel timer'), click: () => run('sleepCancel', timerId) }
      ]
    },
    {
      label: t('音量', 'Volume'),
      submenu: [
        item('mute', t('静音', 'Mute'), initial.mute),
        { type: 'separator' },
        ...[0, 25, 50, 75, 100].map((n) => ({ label: n + '%', click: () => run('volume', n / 100) }))
      ]
    },
    { type: 'separator' },
    item('mini', t('迷你模式', 'Mini player'), initial.mini),
    { ...item('miniUnlock', t('解锁迷你窗口', 'Unlock mini player')), visible: !!initial.miniLocked },
    item('island', t('音乐岛', 'Music Island'), initial.island),
    {
      ...item('wallpaperMode', t('动态壁纸', 'Live wallpaper'), !!initial.wallpaperMode),
      enabled: initial.wallpaperMode !== undefined
    },
    item('desktop', t('桌面歌词', 'Desktop lyrics'), initial.desktop),
    {
      label: t('歌词窗口', 'Lyrics window'),
      submenu: [
        item('lock', t('锁定桌面歌词', 'Lock lyrics'), initial.locked),
        item('recenter', t('移回桌面歌词', 'Recenter lyrics'))
      ]
    },
    {
      label: t('下载管理', 'Downloads'),
      submenu: [
        item('pauseDownloads', t('暂停全部下载', 'Pause all downloads')),
        item('resumeDownloads', t('继续全部下载', 'Resume all downloads'))
      ]
    },
    { type: 'separator' },
    item('musicAccounts', t('音源账号', 'Music accounts')),
    item('settings', t('设置', 'Settings')),
    item('quit', t('退出 LightMusic', 'Quit LightMusic'))
  ])
  menu.on('menu-will-show', () => {
    const view = snapshot()
    const action = (id: TrayAction) => menu.getMenuItemById(id)!
    const timer = menu.getMenuItemById('sleepTimer')!
    timerId = view.sleep?.sleepId
    timer.visible = !!timerId
    if (view.sleep) {
      timer.label = t('定时停止 · ', 'Sleep timer · ') + timerLabel(view.sleep, view.en, Date.now(), true) +
        (view.sleep.quitAfter ? t(' · 退出', ' · Quit') : '')
      action('sleepExtend').enabled = canExtend(view.sleep)
    }
    action('toggle').enabled = view.available
    for (const id of ['like', 'previous', 'next'] as const) action(id).enabled = !!view.track
    action('like').checked = view.liked
    action('main').label = view.mainClickThrough ? t('解锁主窗口', 'Unlock main window') : t('打开 LightMusic', 'Open LightMusic')
    action('mainTop').checked = !!view.mainTop
    action('mainTop').enabled = view.mainTop !== undefined
    action('lock').checked = view.locked
    action('miniUnlock').visible = !!view.miniLocked
    action('wallpaperMode').enabled = view.wallpaperMode !== undefined
    action('wallpaperMode').checked = !!view.wallpaperMode
    for (const id of ['mute', 'mini', 'island', 'desktop'] as const) action(id).checked = view[id]
    action('pauseDownloads').enabled = !!view.downloadActive
    action('resumeDownloads').enabled = !!view.downloadPaused
  })
  return menu
}
