// Same CSS rectangle as the temporary unlock strip. Electron bounds and cursor are in DIP.
export const unlockStrip = { width: 184, height: 56 } as const
export function overUnlockStrip(bounds: Rect, cursor: { x: number; y: number }, zoom: number) {
  const x = cursor.x - bounds.x
  const y = cursor.y - bounds.y
  return x >= 0 && x < bounds.width && y >= 0 && y < bounds.height &&
    y < Math.ceil(unlockStrip.height * zoom) && Math.abs(x - bounds.width / 2) <= Math.ceil(unlockStrip.width * zoom / 2)
}

export const zoomSteps = [50, 67, 75, 80, 90, 100, 110, 125, 150] as const
export const desktopDefaults = {
  nativeSmtc: false,
  systemMediaCover: 'off',
  uiZoomEnabled: false,
  uiZoomStep: 80,
  minimizeToTray: false,
  mainCornerCompatibility: false,
  hideTaskbarIcon: false,
  mainTop: false,
  titlebarSide: 'right',
  hideFullscreenButton: false,
  nativeMacTrafficLights: false,
  nativeMacFullscreen: true,
  wallpaperDisplay: 'auto',
  wallpaperStyle: 'follow',
  wallpaperIdle: 'dim',
  wallpaperShade: 30,
  wallpaperMacDock: false
}
type Zoom = Pick<typeof desktopDefaults, 'uiZoomEnabled' | 'uiZoomStep'>
export function requestedZoom(p: Zoom) {
  return p.uiZoomEnabled ? p.uiZoomStep : 100
}
export function zoomPatch(p: Zoom, direction: -1 | 0 | 1) {
  const at = zoomSteps.findIndex((v) => v === requestedZoom(p))
  const next =
    direction === 0 ? 100 : zoomSteps[Math.max(0, Math.min(zoomSteps.length - 1, at + direction))]
  return next === 100 ? { uiZoomEnabled: false } : { uiZoomEnabled: true, uiZoomStep: next }
}
// Fit magnification to the usable area. Only an explicit preset may shrink the UI below 100%.
export function fitZoom(p: Zoom, width: number, height: number) {
  const requested = requestedZoom(p)
  if (requested <= 100) return requested
  const limit = Math.floor(Math.min((width * 100) / 690, (height * 100) / 490))
  return Math.min(requested, Math.max(100, limit))
}
type Rect = { x: number; y: number; width: number; height: number }
export type DesktopDisplay = { id: number; label: string; bounds: Rect; scale: number; primary: boolean }
export type Windowing = {
  platform: string
  wayland?: boolean
  tray: boolean
  fullscreen: boolean
  zoom: number
  displays: DesktopDisplay[]
  selected: string
  fallback: boolean
  wallpaper: 'off' | 'starting' | 'active' | 'hidden' | 'error' | 'unsupported'
}
const coords = ({ x, y, width, height }: Rect) => [x, y, width, height].join(',')
export const displayKey = (d: DesktopDisplay) => d.id + '@' + coords(d.bounds)
export function selectDisplay(displays: DesktopDisplay[], key: string, autoId?: number) {
  const [id, box] = key.split('@')
  const match =
    displays.find((d) => d.id !== -1 && d.id !== -10 && String(d.id) === id) ??
    displays.find((d) => coords(d.bounds) === box)
  const display =
    match ?? displays.find((d) => d.id === autoId) ?? displays.find((d) => d.primary) ?? displays[0]
  return { display, fallback: !match && key !== 'auto' }
}
export function validDesktop(k: string, v: unknown) {
  switch (k) {
    case 'systemMediaCover':
      return v === 'off' || v === '300' || v === '512' || v === '1024' || v === 'original'
    case 'uiZoomStep':
      return zoomSteps.some((step) => step === v && step !== 100)
    case 'titlebarSide':
      return v === 'left' || v === 'right'
    case 'wallpaperDisplay':
      return (
        v === 'auto' ||
        (typeof v === 'string' && /^-?\d{1,16}@-?\d{1,8},-?\d{1,8},[1-9]\d{0,7},[1-9]\d{0,7}$/.test(v))
      )
    case 'wallpaperStyle':
      return v === 'follow' || v === 'lyrics' || v === 'cover'
    case 'wallpaperIdle':
      return v === 'dim' || v === 'keep' || v === 'hide'
    case 'wallpaperShade':
      return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 85
    default:
      return true
  }
}
