import type { SceneSource } from './sceneSource'
import type { Track } from './model'

export type TrayView = {
  sleep?: import('../core/sleepClock').SleepPlan
  dialog?: SceneSource
  origin?: { x: number; y: number }
  downloadActive?: number
  downloadPaused?: number
  upcoming?: string
  track?: Pick<Track, 'id' | 'title' | 'artist' | 'cover'> & {
    session: number
    by: ReturnType<typeof import('./trackCredits').creditLabels>
  }
  volume: number
  mute: boolean
  playing: boolean
  available: boolean
  liked: boolean
  mini: boolean
  island: boolean
  wallpaperMode?: boolean
  desktop: boolean
  locked: boolean
  miniLocked?: boolean
  mainClickThrough?: boolean
  mainTop?: boolean
  uiFont?: string
  en: boolean
  reduce: boolean
  background: string
  foreground: string
  accent: string
}

export const trayActions = [
  'ready',
  'dismiss',
  'sleepExtend',
  'sleepCancel',
  'pauseDownloads',
  'resumeDownloads',
  'main',
  'credit',
  'mute',
  'volume',
  'toggle',
  'previous',
  'next',
  'queue',
  'like',
  'mini',
  'miniUnlock',
  'mainTop',
  'island',
  'wallpaperMode',
  'desktop',
  'lock',
  'recenter',
  'settings',
  'musicAccounts',
  'quit'
] as const
export type TrayAction = (typeof trayActions)[number]

// Electron's work area and cursor use screen DIPs. Keep the animation
// anchored to the invoking edge, including on displays with negative origins.
export function trayPlacement(
  area: { x: number; y: number; width: number; height: number },
  cursor: { x: number; y: number }
) {
  const width = Math.min(368, area.width)
  const height = Math.min(436, area.height)
  const above = cursor.y - area.y
  const below = area.height - above
  const up = above >= height || (below < height && above >= below)
  const x = Math.round(Math.max(area.x, Math.min(cursor.x - width / 2, area.x + area.width - width)))
  const y = Math.max(area.y, Math.min(up ? cursor.y - height : cursor.y, area.y + area.height - height))
  const percent = (offset: number, size: number) => Math.max(0, Math.min(100, 100 * offset / size))
  return {
    bounds: { x, y, width, height },
    origin: { x: percent(cursor.x - x, width), y: percent(cursor.y - y, height) }
  }
}
