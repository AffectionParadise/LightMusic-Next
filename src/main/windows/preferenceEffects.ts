import type { BrowserWindow } from 'electron'
import type { Prefs } from '../../shared/model'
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
