export const homeProtocols = ['jellyfin', 'emby', 'plex', 'subsonic', 'openSubsonic', 'webdav'] as const
export type HomeProtocol = (typeof homeProtocols)[number]
export const homeNames: Record<HomeProtocol, string> = {
  jellyfin: 'Jellyfin',
  emby: 'Emby',
  plex: 'Plex',
  subsonic: 'Subsonic / Navidrome',
  openSubsonic: 'OpenSubsonic · API Key',
  webdav: 'WebDAV'
}
export const needsUsername = (protocol: HomeProtocol) =>
  protocol === 'subsonic' || protocol === 'webdav' || protocol === 'openSubsonic'
export const supportsRemote = (protocol: HomeProtocol = 'jellyfin') =>
  protocol === 'jellyfin' || protocol === 'emby'
export const homeActions = [
  'connect',
  'reconnect',
  'disconnect',
  'forget',
  'browse',
  'folder',
  'sessions',
  'pollSessions',
  'stopSessionPoll',
  'download',
  'remote',
  'cancel',
  'export',
  'exportFolia',
  'preview',
  'previewPage',
  'merge',
  'mergeNotes',
  'dismiss'
] as const
export const remoteKeys = ['PreviousTrack', 'PlayPause', 'NextTrack', 'Stop'] as const
export type HomeCommand = {
  type: 'home'
  action: (typeof homeActions)[number]
  value?: string
  address?: string
  protocol?: HomeProtocol
  username?: string
  token?: string
  save?: boolean
  page?: number
  key?: (typeof remoteKeys)[number]
}
export type HomeAudio = { id: string; title: string; artist: string; album: string; download: boolean }
export type HomeView = {
  host?: string
  protocol?: HomeProtocol
  folder?: string
  folders?: { id: string; name: string }[]
  saved: boolean
  busy: boolean
  items: HomeAudio[]
  page: number
  query: string
  more: boolean
  sessions: { device: string; id: string; title: string }[]
  importReport?: ImportNotesReport
  previewPage?: number
  previewTotal?: number
  exportedNotes?: { count: number; skipped: number }
  preview?: {
    key: string
    title: string
    position?: number
    marks: number
    current?: number
    localMarks: number
    tags?: number
    comments?: number
  }[]
}
export const previewPageSize = 50
export type ImportNotesReport = { folia: boolean; names: string[]; unmatched: number; skipped: number }
