import { app, Menu, nativeTheme, powerMonitor, type NativeImage } from 'electron'
import { installedSources } from '../../shared/sources'
import type { State } from '../../shared/model'
import { listener, onListenerChange } from '../../services/integrations/sourceAccount'
import { systemLanguage } from '../preferences/applySettings'
import type { Library } from '../library/library'

// 各类监听按启动先后挂载。即使在恢复途中退出，也只释放已建立的订阅。
export function createSessionEvents() {
  const release: (() => void)[] = []
  return {
    observeAccounts(lib: Library, broadcast: () => void) {
      const sync = () => lib.historyBook.setAccounts(installedSources, (source) => listener(source)?.user.id)
      sync()
      release.push(onListenerChange(() => {
        if (sync()) {
          broadcast()
          lib.later()
        }
      }))
    },
    observeLanguage(s: State, trayActions: () => void, refresh: () => void) {
      const focus = () => {
        if (!s.prefs.languageSystem) return
        const previous = s.prefs.language
        systemLanguage(s)
        if (s.prefs.language !== previous) {
          trayActions()
          refresh()
        }
      }
      app.on('browser-window-focus', focus)
      release.push(() => app.off('browser-window-focus', focus))
    },
    prepareDesktop(s: State, clock: { suspend(): void; resume(): void }, icon: NativeImage, activate: () => void) {
      const suspend = () => clock.suspend()
      const resume = () => clock.resume()
      powerMonitor.on('suspend', suspend)
      powerMonitor.on('resume', resume)
      release.push(() => powerMonitor.off('suspend', suspend), () => powerMonitor.off('resume', resume))
      s.nativeOutput = process.platform === 'win32'
      s.softwareGraphics =
        app.commandLine.hasSwitch('disable-gpu') ||
        // ANGLE 的软件后端也可能报告合成已启用，不能按独显的画布开销调度。
        ['use-angle', 'use-gl'].some(key => app.commandLine.getSwitchValue(key).startsWith('swiftshader')) ||
        !app.isHardwareAccelerationEnabled() ||
        /disabled|software|unavailable/.test(app.getGPUFeatureStatus().gpu_compositing)
      if (!s.nativeOutput) s.prefs.output = 'browser'
      if (process.platform === 'darwin') {
        app.dock?.setIcon(icon)
        Menu.setApplicationMenu(
          Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
        )
        app.on('activate', activate)
        release.push(() => app.off('activate', activate))
      }
    },
    observeTheme(s: State, refresh: () => void) {
      const sync = () => {
        s.dark = nativeTheme.shouldUseDarkColors
        refresh()
      }
      s.dark = nativeTheme.shouldUseDarkColors
      nativeTheme.on('updated', sync)
      release.push(() => nativeTheme.off('updated', sync))
    },
    dispose() {
      for (const stop of release.splice(0).reverse()) stop()
    }
  }
}
