export type Decision = {
  kind:
    | 'download'
    | 'trash'
    | 'playlist'
    | 'edit'
    | 'backup'
    | 'update'
    | 'install'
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
  release?: import('./update').ReleaseInfo
  confirm?: string
  cancel?: string
  alternate?: string
  includeDesigns?: boolean
  danger?: boolean
  items?: { title: string; detail?: string; badge?: string; reason?: string }[]
  files?: { count: number; bytes: number }
  lyrics?: { path: string; bytes: number; inferred: boolean; bit?: number }[]
}
export function companionBit(path: string) {
  if (/\.cover\.png$/i.test(path)) return 8
  if (/\.trans\.[^.]+$/i.test(path)) return 2
  if (/\.roma\.[^.]+$/i.test(path)) return 4
  return 1
}

export function fileBit(file: { path: string; bit?: number }) {
  return file.bit ?? companionBit(file.path)
}
export function isCompanionAnswer(value: unknown): value is `companions:${number}` {
  return typeof value === 'string' && /^companions:([1-9]|[12][0-9]|3[01])$/.test(value)
}
export type DecisionAnswer =
  | `companions:${number}`
  | 'cancel'
  | 'confirm'
  | 'trash'
  | 'trashLyrics'
  | 'trashAllLyrics'
  | 'alternate'
  | 'skipDesigns'
  | 'skipUpdate'
  | 'remindUpdate'
export type DecisionRequest = { token: string; decision?: Decision }
