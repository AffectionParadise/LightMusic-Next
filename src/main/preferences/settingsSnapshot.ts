import type { Prefs, State } from '../../shared/model'

// Only the main window can open a settings session. Keep the snapshot here:
// nested effect profiles never need to cross the scalar settings-patch IPC.
type DisplayState = Pick<State, 'prefs' | 'scenes' | 'wallpaper'>
export function settingsSnapshot(id: string, { prefs, scenes, wallpaper }: DisplayState) {
  return structuredClone({ id, prefs, scenes, wallpaper })
}

export function changedPreferences(original: Prefs, current: Prefs): Partial<Prefs> {
  // Property presence also controls side effects (cache trimming, lyrics, theme).
  // In particular, do not replay unchanged arrays and per-style parameters.
  const patch: Partial<Prefs> = {}
  for (const key of Object.keys(original) as (keyof Prefs)[]) {
    const before = original[key]
    const after = current[key]
    if (before === after) continue
    if (typeof before === 'object' && JSON.stringify(before) === JSON.stringify(after)) continue
    Object.assign(patch, { [key]: before })
  }
  return patch
}
