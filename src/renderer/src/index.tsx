import { Wallpaper } from './features/desktop/Wallpaper'
import { MusicIsland } from './features/island/MusicIsland'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { prepareQueueIcons } from './ui/Controls'
import { TrayMenu } from './features/tray/TrayMenu'
import './style.css'
import './ui/widgets.css'
import './ui/dialogSurface.css'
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
const surfaces: Record<string, typeof App> = {
  '#wallpaper': Wallpaper,
  '#island': MusicIsland,
  '#island-card': MusicIsland,
  '#island-menu': MusicIsland,
  '#tray': TrayMenu
}
const Surface = surfaces[location.hash] ?? App
const root = document.getElementById('root')!
createRoot(root).render(<Surface />)
if (location.hash === '#main') {
  requestAnimationFrame(() => {
    if (!root.hasChildNodes()) prepareQueueIcons()
  })
}
