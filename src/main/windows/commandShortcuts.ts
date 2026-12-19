import { BrowserWindow, globalShortcut } from 'electron'
import { globalAllowed, acceleratorFor } from '../../shared/commandKeys'
import type { Prefs } from '../../shared/model'

// Own only explicitly opted-in accelerators, and release them while a player
// window is focused. Text editors, menus and key capture then get first refusal.
export function backgroundCommands(trigger: (id: string) => void) {
  let last: Prefs['commandKeys'] | undefined
  const registered: string[] = []
  let failures: string[] = []
  let attempted: Prefs['commandKeys'] = {}
  let generation = 0
  function release() {
    generation++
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
        failures = failures.filter(
          (id) => p.commandKeys[id]?.global && p.commandKeys[id].key === attempted[id]?.key
        )
        return failures
      }
      if (last === p.commandKeys) return failures
      release()
      last = attempted = p.commandKeys
      const current = generation
      failures = []
      for (const [id, item] of Object.entries(last)) {
        if (!item.global) continue
        if (!globalAllowed(item.key)) {
          failures.push(id)
          continue
        }
        const accelerator = acceleratorFor(item.key, process.platform)
        try {
          if (
            !globalShortcut.isRegistered(accelerator) &&
            globalShortcut.register(accelerator, () => {
              if (current === generation && !BrowserWindow.getFocusedWindow()) trigger(id)
            })
          ) {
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
