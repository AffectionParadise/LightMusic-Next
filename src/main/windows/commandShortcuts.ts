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
  // Some Wayland portals accept registration but never deliver a key. Only record real
  // callbacks, and only for the current combination during this app session.
  const delivered = new Map<string, string>()
  let generation = 0
  function release() {
    generation++
    for (const accelerator of registered) globalShortcut.unregister(accelerator)
    registered.length = 0
    last = undefined
  }
  return {
    release,
    get received() {
      return [...delivered.keys()]
    },
    sync(p: Prefs) {
      for (const [id, key] of delivered) {
        const binding = p.commandKeys[id]
        if (!p.shortcutsOn || !binding?.global || binding.key !== key) delivered.delete(id)
      }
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
              if (current !== generation || BrowserWindow.getFocusedWindow()) return
              delivered.set(id, item.key)
              trigger(id)
            })
          ) {
            registered.push(accelerator)
            continue
          }
        } catch {
          /* Invalid on this OS or already taken. Keep the in-app key. */
        }
        delivered.delete(id)
        failures.push(id)
      }
      return failures
    }
  }
}
