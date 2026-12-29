import type { Track } from './model'

export const kinds = ['day', 'week', 'month', 'quarter', 'year', 'all', 'custom'] as const
export type Kind = (typeof kinds)[number]
export type Query =
  | { kind: Exclude<Kind, 'custom' | 'all'>; day: number }
  | { kind: 'custom'; day: number; end: number }
  | { kind: 'all' }
export type Span = { start: number; end: number }
export type Step = 'period' | 'day' | 'week' | 'month' | 'year'

export type Song = Pick<Track, 'id' | 'title' | 'artist'>
export type Ranked = Song & { ms: number }
export type Bucket = Span & { ms: number; lead?: Ranked }
export type ListeningSegment = { label: number; ms: number; count: number; fresh: number; days: number }
export type Breakdown = {
  by: 'hour' | 'weekend' | 'third' | 'month' | 'quarter' | 'year' | 'half'
  segments: ListeningSegment[]
  firstTracks: number
  returningTracks: number
  repeatedTracks: number
  repeatedMs: number
}

export type PlayGroup = { name: string; ms: number; other?: boolean }
export type PlayDimension = 'source' | 'origin' | 'list'
export type PlaySample = { eligible: number; matched: number }
export type PlayBehavior = {
  whole: number
  coverage: PlaySample
  brief?: PlaySample & { seconds: number }
  restarted: PlaySample
}
export type ListeningDetails =
  | { state: 'inconsistent' | 'totals' }
  | {
      state: 'covered'
      ms: number
      count: number
      sessions: { count: number; longestMs: number; medianMs: number }
      podcastMs: number
      groups: Record<PlayDimension, PlayGroup[]>
      albumNames: PlayGroup[]
      behavior: PlayBehavior
    }

export type DayTrack = Pick<Track, 'id' | 'title' | 'artist'> & { ms: number; days: number }
export type Footprint = DayTrack & { firstDay: number; priorDay?: number }
export type FootprintGroup = {
  kind: 'first' | 'recent' | 'gap'
  count: number
  ms: number
  examples: Footprint[]
}
export type WeekCell = { ms: number; days: number; lead?: DayTrack }
export type MonthTrack = DayTrack & { months: number }
export type TimedSpan = Span & { ms: number }
export type ArtistSummary = {
  name: string
  ms: number
  count: number
  lead: DayTrack
  tied: number
}
export type ListeningPatterns = {
  medianMs?: number
  progress?: { current: TimedSpan; previous: TimedSpan }
  overlap?: { common: number; union: number }
  followUp?: { eligible: number; repeated: number }
  topFiveMs?: number
  months?: { leaders: MonthTrack[]; tied: number }
  artists: ArtistSummary[]
}
export type ListeningInsightsData = {
  patterns?: ListeningPatterns
  hasEarlier: boolean
  timeLeaders: { id: string; days: number }[]
  dayLeaders: DayTrack[]
  dayRange: { min: number; max: number; tied: number }
  groups: FootprintGroup[]
  cells: WeekCell[]
}

export type LibraryDimension = 'album' | 'genre' | 'decade' | 'tempo' | 'liked'
export type LibraryGroup = PlayGroup & { source?: string; releaseId?: string }
export type ListeningLibrary = Record<LibraryDimension, { knownMs: number; groups: LibraryGroup[] }>

export type ListeningReport = {
  insights?: ListeningInsightsData
  plays?: ListeningDetails
  library?: ListeningLibrary
  scoped?: boolean
  scopedPlays?: number
  breakdown: Breakdown
  year: number
  years: number[]
  ms: number
  days: number
  streak: number
  streakStart: number
  daily: number[]
  weekdays: number[]
  artistCount: number
  count: number
  query: Query
  range: Span
  step: Step
  buckets: Bucket[]
  previous?: Span & { ms: number }
  hasData: boolean
  periods: number[]
  tracks: Ranked[]
  artists: { name: string; ms: number; count: number }[]
}
