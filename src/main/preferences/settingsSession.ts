import type { Command, Prefs, State } from '../../shared/model'
import { pageReset } from '../../shared/settingsDefaults'
import { changedPreferences, settingsSnapshot } from './settingsSnapshot'

type Snapshot = ReturnType<typeof settingsSnapshot>
export type SettingsChange = {
  patch: Partial<Prefs>
  resetScenes?: boolean
  restore?: Snapshot
  current: () => boolean
}

// 回退和单页重置都可能弹出二次确认。即使窗口复用同一编号，旧快照也不能覆盖新会话。
export class SettingsSession {
  private opened?: Snapshot

  prepare(
    c: Extract<Command, { type: 'settingsSession' | 'resetSettingsPage' }>,
    s: State
  ): SettingsChange | string {
    if (c.type === 'settingsSession' && c.action !== 'revert') {
      if (c.action === 'open') this.opened = settingsSnapshot(c.id, s)
      else if (this.opened?.id === c.id) this.opened = undefined
      return ''
    }
    const original = this.opened
    if (!original || original.id !== c.id) return 'Settings session expired'
    const current = () => this.opened === original
    if (c.type === 'resetSettingsPage') {
      const { patch, items } = pageReset(c.page, s)
      return items.length ? { patch, current, resetScenes: c.page === 'themes' } : ''
    }
    return { patch: changedPreferences(original.prefs, s.prefs), restore: original, current }
  }
}
