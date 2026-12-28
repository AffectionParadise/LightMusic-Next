import { app, type BrowserWindow } from 'electron'
import { checkUpdate, cancelUpdate, scheduleStartupCheck, type UpdateProgress } from '../updater'
import { readReminder } from '../../shared/update'
import { closeUpdateHistory } from '../updateHistory'
import type { Library } from '../library/library'

export function createUpdateChecks({
  lib,
  root,
  profile,
  isExiting,
  broadcast,
  mainWindow
}: {
  lib: Library
  root: string
  profile: string
  isExiting: () => boolean
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  mainWindow: () => BrowserWindow | undefined
}) {
  const s = lib.s
  const reportUpdate: UpdateProgress = (message, kind, manual, detail) => {
    s.updateMessage = message
    s.updateFeedback = { id: (s.updateFeedback?.id ?? 0) + 1, kind, manual, time: Date.now(), ...detail }
    // 下载进度仅为瞬时状态，不触发曲库写入或音频重同步。
    if (!isExiting()) broadcast('state', s)
  }
  let startupUpdateTimer: NodeJS.Timeout | undefined
  let reminderTimer: NodeJS.Timeout | undefined
  function scheduleUpdateReminder() {
    clearTimeout(reminderTimer)
    const reminder = readReminder(s.prefs.updateReminder)
    if (!reminder?.until || !app.isPackaged) return
    const { until, version } = reminder
    const delay = Math.max(0, until - Date.now())
    reminderTimer = setTimeout(
      () => {
        if (isExiting()) return
        if (Date.now() < until) return scheduleUpdateReminder()
        const main = mainWindow()
        if (!main || main.isDestroyed()) return
        if (
          !main.isVisible() ||
          main.isMinimized() ||
          s.updateFeedback?.kind === 'loading' ||
          s.updateFeedback?.kind === 'prompt'
        ) {
          reminderTimer = setTimeout(scheduleUpdateReminder, 30000)
          reminderTimer.unref()
          return
        }
        s.prefs.updateReminder = ''
        lib.later()
        if (s.prefs.autoCheckUpdates && !process.env.LIGHTMUSIC_PROFILE) void runUpdate(main, true)
        else
          reportUpdate(
            (s.prefs.language === 'en' ? 'Update reminder · LightMusic ' : '更新提醒 · LightMusic ') +
              version,
            'info',
            true,
            { reminder: true }
          )
      },
      Math.min(delay, 2147483647)
    )
    reminderTimer.unref()
  }
  function runUpdate(main: BrowserWindow, automatic = false) {
    // 先前手动检查或到期提醒已经覆盖启动检查。
    clearTimeout(startupUpdateTimer)
    return checkUpdate(
      main,
      root,
      profile,
      s.prefs.language === 'en',
      reportUpdate,
      {
        channel: s.prefs.updateChannel,
        get reminder() {
          return s.prefs.updateReminder
        },
        remember(value) {
          s.prefs.updateReminder = value
          lib.later()
          scheduleUpdateReminder()
        }
      },
      automatic ? { download: s.prefs.autoDownloadUpdates } : undefined
    )
  }
  return {
    reportUpdate,
    runUpdate,
    scheduleUpdateReminder,
    start() {
      scheduleUpdateReminder()
      startupUpdateTimer = scheduleStartupCheck(
        app.isPackaged,
        process.env.LIGHTMUSIC_PROFILE,
        () => s.prefs,
        () => {
          const main = mainWindow()
          if (!isExiting() && main && !main.isDestroyed()) void runUpdate(main, true)
        }
      )
    },
    close() {
      clearTimeout(startupUpdateTimer)
      clearTimeout(reminderTimer)
      closeUpdateHistory()
      cancelUpdate()
    }
  }
}
