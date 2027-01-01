import type { BrowserWindow } from 'electron'
import type { Prefs } from '../../shared/model'
import { desktopDefaults } from '../../shared/desktop'
import { miniInteraction } from '../../shared/windowOptions'

export { miniInteraction }

export function windowPin(role: 'main' | 'mini' | 'desktop', p: Pick<Prefs, 'deskTop' | 'miniTop'>) {
  return role === 'desktop' ? p.deskTop : role === 'mini' && p.miniTop
}

export function syncMiniWindow(
  win: BrowserWindow,
  { locked, skip }: ReturnType<typeof miniInteraction>,
  closePanel: () => void
) {
  if (locked) closePanel()
  win.setIgnoreMouseEvents(locked)
  if (process.platform !== 'darwin') win.setSkipTaskbar(skip)
}

// 只记住这次写入涉及的原值。比较校验后的实际值，避免重复设置置顶改变原生窗口层级。
export function windowEffects(prefs: Prefs, patch: Partial<Prefs>) {
  const keys = Object.keys(patch) as (keyof Prefs)[]
  const previous = keys.map((key) => prefs[key])
  return () => {
    const changed = new Set(keys.filter((key, index) => !Object.is(previous[index], prefs[key])))
    const any = (...fields: (keyof Prefs)[]) => fields.some((key) => changed.has(key))
    return {
      desktop: [...changed].some((key) => Object.hasOwn(desktopDefaults, key)),
      miniCorners: changed.has('corners'),
      miniInteraction: any('miniClickThrough', 'miniSkipTaskbar'),
      pip: any('pipLock', 'rememberPip', 'pipSnap'),
      resize: changed.has('windowSize'),
      dock: any(
        'miniEdge',
        'miniPosition',
        'miniWidth',
        'miniHide',
        'miniHideDelay',
        'miniPeekSize',
        'miniQueueRows'
      ),
      shadow: changed.has('shadow'),
      material: any('material', 'playerMaterial'),
      language: any('language', 'languageSystem'),
      lyrics: any('lock', 'deskTop', 'deskMode', 'deskSize', 'deskTitle', 'deskAlign', 'furigana'),
      miniTop: changed.has('miniTop')
    }
  }
}
export type WindowEffects = ReturnType<ReturnType<typeof windowEffects>>
