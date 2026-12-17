export type PodcastView = {
  cleanup:boolean
  busy: boolean
  selected: string
  feeds: { id: string; title: string }[]
  episodes: { id: string; title: string; date: string }[]
}
export type PodcastCommand = {
  type: 'podcast'
  action: 'add' | 'open' | 'remove' | 'get' | 'cancel' | 'cleanup'
  id: string
}
