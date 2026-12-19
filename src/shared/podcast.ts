export type PodcastView = {
  cleanup:boolean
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
