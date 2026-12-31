import { createRoot } from 'react-dom/client'
import type { ReactNode } from 'react'
import { role } from './audio/windowBridge'
import './style.css'
import './ui/widgets.css'
import './ui/dialogSurface.css'
import './ui/cardMaterial.css'
import './ui/components.css'
import './ui/disclosure.css'
import './ui/forms.css'
import './features/spectrum/spectrum.css'
import './features/player/playback.css'
import './features/catalogue/explore.css'
import './features/catalogue/catalogue.css'
import './features/comments/comments.css'
import './features/video/video.css'
import './features/mini/mini.css'
import './fonts.css'
import './features/settings/settings.css'
import './ui/buttonMotion.css'
import './ui/compactLayout.css'
import './ui/surfaceMotion.css'
import './ui/emptyState.css'
import './ui/entityCover.css'
async function surface(role: string): Promise<() => ReactNode> {
  switch (role) {
    case 'wallpaper':
      return (await import('./features/desktop/Wallpaper')).Wallpaper
    case 'island':
    case 'island-card':
    case 'island-menu':
      return (await import('./features/island/MusicIsland')).MusicIsland
    case 'tray':
      return (await import('./features/tray/TrayMenu')).TrayMenu
    default:
      return (await import('./App')).App
  }
}
const root = document.getElementById('root')!
void surface(role).then(Surface => {
  createRoot(root).render(<Surface />)
  if (role === 'main') requestAnimationFrame(() => {
    if (!root.hasChildNodes()) void import('./ui/Controls').then(ui => ui.prepareQueueIcons())
  })
}).catch(error => {
  // 加载中断仅重试一次，损坏的资源包不能循环重载。
  if (performance.getEntriesByType('navigation').some(e => (e as PerformanceNavigationTiming).type === 'reload'))
    throw error
  location.reload()
})
