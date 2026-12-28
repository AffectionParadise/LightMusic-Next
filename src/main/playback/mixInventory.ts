import type { State } from '../../shared/model'
import type { MixInstaller } from './mixInstaller'

// 切到其他目录再切回也会使旧结果过期。启动时只登记文件状态，安装或卸载完成后才触发同步。
export function mixInventory(
  installer: Pick<MixInstaller, 'dir' | 'inventory'>,
  state: () => State,
  isExiting: () => boolean,
  changed: () => void,
  notify: () => void
) {
  let revision = 0
  return async (startup = false) => {
    const id = ++revision
    const dir = installer.dir
    const sizes = await installer.inventory()
    if (isExiting() || id !== revision || dir !== installer.dir) return
    const s = state()
    const sync = s.mixFiles?.[4] !== sizes[4] || s.prefs.foliaAnalysis
    s.mixFiles = sizes
    if (!startup) {
      if (sync) changed()
      else notify()
    }
  }
}
