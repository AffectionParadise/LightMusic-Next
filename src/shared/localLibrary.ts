export const matchFields = ['fillTitle', 'fillArtist', 'fillAlbum', 'fillCover'] as const
export const musicCareFields = ['title', 'artist', 'album', 'cover'] as const
export const musicCareItemLimit = 20000
export type LocalMatch = Partial<Record<typeof musicCareFields[number], string>>
export type LibraryGrouping = Partial<Record<'artist' | 'album', { id: string; name: string }>>
export type FolderOptions = { scan?:Pick<ImportOptions,'recursive'|'minimum'|'audioOnly'>; watch: boolean; rules: string; ignored: string[] }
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
  pendingReview?: number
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
export type ImportOptions = {recursive:boolean; minimum:number; audioOnly:boolean; register:boolean; watch:boolean}
export type ImportState = { state:'idle'|'picking'|'running'|'paused'|'done'|'cancelled'|'error'; scanned:number; added:number; skipped:number; failed:number; current?:string; issues?:string[] }
export type MusicCareCommand =
  | { type: 'musicCare'; action: 'group'; by: keyof LibraryGrouping; items: string[]; target?: string; name?: string }
  | { type:'musicCare'; action:'compare'|'cancel'|'ignored' }
  | { type:'musicCare'; action:'ignore'|'unignore'; items:string[] }
  | { type:'musicCare'; action:'fill'|'restore'; items:string[]; fields:(keyof LocalMatch)[] }
export type IgnoreEdit = { type:'catalogFile'; id:string; file:string } & (
  | { action:'read' }
  | { action:'preview'|'save'|'remove'; text:string; version:string }
)
export type IgnoreReply = {
  file?:string; text?:string; version?:string; error?:string; saved?:boolean
  impact?: { count:number; restored:number; songs:string[]; lists:string[] }
}
export type LocalCommand =
  | IgnoreEdit
  | {type:'catalogFile';id:string;action:'choose'}
  | {type:'musicImport'; action:'start'; options:ImportOptions}
  | {type:'musicImport'; action:'pause'|'resume'|'cancel'|'status'|'dismiss'}
  | { type: 'librarySettings'; action: 'status' | 'fill' | 'stop' | 'restore' | 'retry' | 'review' }
  | { type: 'catalogWatch'; id?: string; enabled: boolean }
  | { type:'catalogDefaults'; id:string }
  | { type: 'catalogRules'; id: string; rules: string }
  | { type: 'catalogIgnore'; id: string; restore?: string }
