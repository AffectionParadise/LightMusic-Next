export type NetEaseInfo = {
  creators?: { role: string; names: string[] }[]
  language?: string
  bpm?: number
  tags?: string[]
  awards?: string[]
  levels?: { name: string; rate?: number; bitrate?: number; bytes?: number }[]
  hearts?: number
  listeners?: number
  intro?: string
  likes?: number
  comments?: number
  shares?: number
  version?: { id: string; title: string; artist: string; duration: number }
  partial?: boolean
}
export type MatchStatus = 'updated' | 'cancelled' | 'unmatched' | 'ineligible' | 'partial' | 'lyricsMissing' | 'lyricsOff'
export type MatchSelection = {
  metadata: 'keep' | 'online' | 'imported'
  cover: 'keep' | 'online' | 'embedded'
  lyrics: 'keep' | 'sidecar' | 'embedded' | 'online' | 'automatic'
}
