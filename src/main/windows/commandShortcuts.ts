import { BrowserWindow, globalShortcut } from 'electron'
import { globalAllowed } from '../../shared/commandKeys'
import type { Prefs } from '../../shared/model'

// Own only explicitly opted-in accelerators, and release them while a player
// window is focused. Text editors, menus and key capture then get first refusal.
export function backgroundCommands(trigger: (id: string) => void) {
  let last: Prefs['commandKeys'] | undefined
  const registered: string[] = []
  let failures: string[] = []
  function release() {
    for (const accelerator of registered) globalShortcut.unregister(accelerator)
    registered.length = 0
    last = undefined
  }
  return {
    release,
    sync(p: Prefs) {
      if (!p.shortcutsOn || BrowserWindow.getFocusedWindow()) {
        if (last) release()
        if (!p.shortcutsOn) failures = []
        return failures.filter((id) => p.commandKeys[id]?.global)
      }
      if (last === p.commandKeys) return failures
      release()
      last = p.commandKeys
      failures = []
      for (const [id, item] of Object.entries(last)) {
        if (!item.global || !globalAllowed(item.key)) continue
        const accelerator = item.key.replace('Meta+', 'Super+').replace('Arrow', '')
        try {
          if (globalShortcut.register(accelerator, () => trigger(id))) {
            registered.push(accelerator)
            continue
          }
        } catch {
          /* Invalid on this OS or already taken. Keep the in-app key. */
        }
        failures.push(id)
      }
      return failures
    }
  }
}
