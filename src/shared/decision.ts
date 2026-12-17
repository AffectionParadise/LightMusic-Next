export type Decision = {
  kind:
    | 'download'
    | 'trash'
    | 'playlist'
    | 'edit'
    | 'backup'
    | 'update'
    | 'warning'
    | 'retry'
    | 'cancel'
    | 'close'
    | 'link'
    | 'audio'
    | 'settings'
    | 'remove'
  title: string
  description: string
  confirm?: string
  cancel?: string
  alternate?: string
  includeDesigns?: boolean
  danger?: boolean
  items?: { title: string; detail?: string; badge?: string; reason?: string }[]
  files?: { count: number; bytes: number }
  lyrics?: { path: string; bytes: number; inferred: boolean }[]
}
export type DecisionAnswer =
  'cancel' | 'confirm' | 'trash' | 'trashLyrics' | 'trashAllLyrics' | 'alternate' | 'skipDesigns'
export type DecisionRequest = { token: string; decision?: Decision }
