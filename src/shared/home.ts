export const homeActions = [
  'connect',
  'reconnect',
  'disconnect',
  'forget',
  'browse',
  'sessions',
  'download',
  'remote',
  'cancel',
  'export',
  'preview',
  'merge',
  'dismiss'
] as const
export const remoteKeys = ['PreviousTrack', 'PlayPause', 'NextTrack', 'Stop'] as const
export type HomeCommand = {
  type: 'home'
  action: (typeof homeActions)[number]
  value?: string
  address?: string
  token?: string
  save?: boolean
  page?: number
  key?: (typeof remoteKeys)[number]
}
export type HomeAudio = { id: string; title: string; artist: string; album: string; download: boolean }
export type HomeView = {
  host?: string
  saved: boolean
  busy: boolean
  items: HomeAudio[]
  page: number
  query: string
  more: boolean
  sessions: { device: string; id: string; title: string }[]
  preview?: {
    key: string
    title: string
    position?: number
    marks: number
    current?: number
    localMarks: number
  }[]
}
