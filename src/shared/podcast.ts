export const retentionDays = [7, 14, 30] as const
export type RetentionDays = typeof retentionDays[number]
export function retentionPeriod(id: string): RetentionDays | 0 | undefined {
  if (id === 'yes') return 7
  if (id === 'no' || id === 'off') return 0
  return retentionDays.find(n => id === n + 'd-trash')
}
export type PodcastView = {
  cleanup: boolean
  retentionDays?: RetentionDays
  busy: boolean
  downloading?: string
  failed?: string
  selected: string
  feeds: { id: string; title: string }[]
  episodes: { id: string; title: string; date: string; format: string; duration?: number; localId: string }[]
}
export type PodcastCommand = {
  type: 'podcast'
  action: 'add' | 'open' | 'remove' | 'get' | 'cancel' | 'cleanup'
  id: string
}
