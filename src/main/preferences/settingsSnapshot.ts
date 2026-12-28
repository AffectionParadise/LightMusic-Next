import type { Prefs, State } from '../../shared/model'

// 仅主窗口可打开设置会话。快照留在此处，嵌套音效配置无需经过仅支持标量的设置补丁 IPC。
type DisplayState = Pick<State, 'prefs' | 'scenes' | 'wallpaper'>
export function settingsSnapshot(id: string, { prefs, scenes, wallpaper }: DisplayState) {
  return structuredClone({ id, prefs, scenes, wallpaper })
}

export function changedPreferences(original: Prefs, current: Prefs): Partial<Prefs> {
  // 字段是否存在也决定缓存裁剪、歌词及主题等副作用，尤其避免重复应用未变的数组和各样式参数。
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
