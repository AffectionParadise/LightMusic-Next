import { app, type BrowserWindow } from 'electron'
import type { State } from '../../shared/model'
import { backgroundCommands } from './commandShortcuts'

// 快捷键注册早于曲库恢复，每次同步和触发都按当前状态判断。
export function createBackgroundShortcuts(
  state: () => State,
  mainWindow: () => BrowserWindow | undefined,
  exiting: () => boolean,
  bring: () => void,
  publish: () => void
) {
  const backgroundKeys = backgroundCommands((id) => {
    const s = state()
    if (exiting() || !s.prefs.shortcutsOn || !s.prefs.commandKeys[id]?.global) return
    const main = mainWindow()
    if (!main || main.isDestroyed()) return
    if (
      ![
        'toggle',
        'play',
        'pause',
        'stop',
        'previous',
        'next',
        'rewind',
        'forward',
        'mute',
        'volumeUp',
        'volumeDown',
        'like',
        'jot',
        'desktop',
        'mini',
        'island',
        'mark',
        'repeatLine',
        'clearLoop',
        'loop',
        'repeat',
        'sequence',
        'repeatOne',
        'shuffle'
      ].includes(id)
    )
      bring()
    syncBackgroundKeys()
    main.webContents.send('command-shortcut', id)
  })
  function syncBackgroundKeys() {
    if (exiting() || !app.isReady()) return
    const s = state()
    const failed = backgroundKeys.sync(s.prefs)
    const received = backgroundKeys.received
    if (
      (s.shortcutFailures || []).join() !== failed.join() ||
      (s.shortcutReceived || []).join() !== received.join()
    ) {
      s.shortcutFailures = failed
      s.shortcutReceived = received
      publish()
    }
  }
  const blurred = () => setImmediate(syncBackgroundKeys)
  return {
    sync: syncBackgroundKeys,
    listen() {
      app.on('browser-window-focus', syncBackgroundKeys)
      app.on('browser-window-blur', blurred)
    },
    release() {
      app.off('browser-window-focus', syncBackgroundKeys)
      app.off('browser-window-blur', blurred)
      backgroundKeys.release()
    }
  }
}
