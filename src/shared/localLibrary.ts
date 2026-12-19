export const matchFields = ['fillTitle', 'fillArtist', 'fillAlbum', 'fillCover'] as const
export type LocalMatch = Partial<Record<'title' | 'artist' | 'album' | 'cover', string>>
export type FolderOptions = { watch: boolean; rules: string; ignored: string[] }
export const emptyFolder = (): FolderOptions => ({ watch: false, rules: '', ignored: [] })
export const ruleLimit = 8192
export type ScanStats = {
  scanned: number
  ignored: number
  unreadable: number
  files: string[]
  checked: number
}
export type WatchState = 'off' | 'starting' | 'watching' | 'scanning' | 'offline' | 'error'
export type FolderView = FolderOptions & { state: WatchState; last?: ScanStats }
export type MatchProgress = {
  state: 'idle' | 'running' | 'done' | 'stopped'
  total: number
  done: number
  updated: number
  failed: number
  rate?: number
  resumeAt?: number
}
export type LocalReport = {
  folders: Record<string, FolderView>
  matching: MatchProgress
  tracks: number
  filled: number
  eligible: number
}
export type LocalCommand =
  | { type: 'librarySettings'; action: 'status' | 'fill' | 'stop' | 'restore' | 'retry' }
  | { type: 'catalogWatch'; id?: string; enabled: boolean }
  | { type: 'catalogRules'; id: string; rules: string }
  | { type: 'catalogIgnore'; id: string; restore?: string }
