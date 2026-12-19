import type { Track } from './model'

export type TrayView = {
  upcoming?: string
  track?: Pick<Track, 'id' | 'title' | 'artist' | 'cover'>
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
  'main',
  'mute',
  'volume',
  'toggle',
  'previous',
  'next',
  'queue',
  'like',
  'mini',
  'island',
  'wallpaperMode',
  'desktop',
  'lock',
  'recenter',
  'settings',
  'quit'
] as const
export type TrayAction = (typeof trayActions)[number]
