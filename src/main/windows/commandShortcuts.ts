import { BrowserWindow, globalShortcut } from 'electron'
import { globalAllowed, acceleratorFor } from '../../shared/commandKeys'
import type { Prefs } from '../../shared/model'

// 仅注册用户明确启用的快捷键，播放器窗口聚焦时释放，让文本编辑器、菜单和按键捕获优先处理。
export function backgroundCommands(trigger: (id: string) => void) {
  let last: Prefs['commandKeys'] | undefined
  const registered: string[] = []
  let failures: string[] = []
  let attempted: Prefs['commandKeys'] = {}
  // 部分 Wayland 门户接受注册却不传递按键，仅记录当前应用会话内现有组合键的实际回调。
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
          /* 系统不支持或已占用，仍保留应用内按键。 */
        }
        delivered.delete(id)
        failures.push(id)
      }
      return failures
    }
  }
}
