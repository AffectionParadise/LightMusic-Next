export const shareLimit = 512 * 1024
export const portableGroups = {
  appearance: ['外观与色彩', 'Appearance'],
  lyrics: ['歌词与舞台', 'Lyrics and stage'],
  spectrum: ['频谱', 'Spectrum'],
  general: ['常规与浏览', 'General and navigation'],
  playback: ['播放与队列', 'Playback and queue'],
  shortcuts: ['快捷键', 'Keyboard shortcuts']
} as const
export type PortableGroup = keyof typeof portableGroups
export const portableIds = Object.keys(portableGroups) as [PortableGroup, ...PortableGroup[]]
export type TransferCommand = { type: 'transferPrefs' } & (
  | { action: 'share'; theme: boolean }
  | { action: 'export'; groups: PortableGroup[] }
  | { action: 'open' }
  | { action: 'paste'; code: string }
  | { action: 'apply'; token: string; groups: PortableGroup[]; keepSongMode?: boolean }
)
export type TransferPreview = {
  source?: 'folia'
  token: string
  groups: { id: PortableGroup; changes: { key: string; from: string; to: string }[] }[]
  skipped: number
}
export type TransferReply = {
  preview?: TransferPreview
  code?: string
  saved?: boolean
  skipped?: number
  error?: boolean
}
