import type { Local } from '../../shared/model'
import type { MediaQuality } from '../../shared/quality'
import type { Context, Results } from '../catalogue/catalogue'
import type { AudioList } from '../media/meAudio'
import type { Purpose } from '../media/mediaPolicy'
import type { SourceLyrics } from '../lyrics/sourceLyrics'
export type EnhancedAudio = 'Hi-Res' | 'Atmosphere' | 'Master'
export type Link = {
  biliDelivery?: import('../../shared/bili').BiliDelivery
  playlist?: AudioList
  url: string
  format: string
  via?: string
  backups?: string[]
  musicdl?: boolean
  fileChecksum?: string
  netEaseFileId?: string
  recording?: { source: string; id: string; seconds: number }
  enhancement?: Exclude<EnhancedAudio, 'Hi-Res'>
}
export type PlaybackRequest = {
  song: Local
  id: string
  signal: AbortSignal
  requested: MediaQuality
  quality: number
  enhanced: boolean
  purpose: Purpose
  backups: string[]
  // Whole-file checksum for this particular rendition, never a URL token.
  confirmChecksum?: (value: unknown) => void
  // Only the transfer-aware stream path can check the finished file as well.
  confirmRecording?: (seconds: number, ...decisions: Record<string, unknown>[]) => void
}
// Only providers with an embedded player need to consult another installed source.
export type SourceFactory = (
  lookup: (id?: string) => Pick<SourceAdapter, 'lyrics' | 'songSections'> | undefined
) => SourceAdapter

export interface SourceAdapter {
  account?: import('../integrations/sourceAccount').ProviderAccount
  clearCatalogue?(): void
  search(q: string, page: number, signal: AbortSignal, categoryId?: string): Promise<Local[]>
  // Match against one bounded response before applying UI pagination.
  searchCandidates?(q: string, signal: AbortSignal): Promise<Local[]>
  searchPage?(q: string, page: number, signal: AbortSignal): Promise<Results>
  program?(id: string, signal: AbortSignal): Promise<Local[]>
  decode?(data: unknown): Local[]
  enrich?(tracks: Local[], signal: AbortSignal, full?: boolean): Promise<void>
  completeTrack?(track: Local, detail: Record<string, unknown>): void
  artistVideo?(row: Record<string, unknown>, artist: string): Local[]
  linkedVideo?(video: Local, purpose: Purpose, signal: AbortSignal): Promise<Local>
  hints?(kind: 'trends' | 'suggest', term: string, signal: AbortSignal): Promise<string[]>
  playlistInfo?(id: string, signal: AbortSignal): Promise<import('../../shared/playlist').PlaylistInfo> | undefined
  albumFields?(
    term: string,
    signal: AbortSignal
  ): Promise<import('../catalogue/collectionInfo').AlbumFields | undefined>
  // Pages the provider implements in place of a generic profile or search handler.
  directBrowse?: readonly Context['kind'][]
  resolvePage?(t: Local, signal: AbortSignal, page: string | undefined): Promise<string | undefined>
  songSections?(
    track: Local,
    signal: AbortSignal
  ): Promise<import('../../shared/songSections').SongSection[]>
  lyricTimeout?: number
  playbackTarget?(
    t: Local,
    signal: AbortSignal,
    purpose: Purpose
  ): Promise<{ track: Local; direct?: string }>
  capture?(id: string, signal: AbortSignal): AsyncIterable<{ data: Buffer; seconds: number; missed: number } | null>
  live?(track: Local, token: string, session: string, signal: AbortSignal): Promise<Response>
  stationInfo?(id: string, signal: AbortSignal): Promise<import('../catalogue/collectionInfo').CollectionFields>
  browse(ctx: Context): Promise<Results>
  recommendation?(code: string, page: number, signal: AbortSignal): Promise<Results>
  websitePlaylists?(page: number, signal: AbortSignal, ids: readonly string[]): Promise<Results>
  favoriteVideos?(saved: Iterable<Local>, page: number, signal: AbortSignal, playlists?: string[]): Promise<Results>
  downloadPages?(kind: Context['kind'], id: string):
    ((page: number, signal: AbortSignal) => Promise<Results>) | undefined
  page(t: Local, id: string): string
  lyrics?(t: Local, signal: AbortSignal): Promise<SourceLyrics | undefined>
  media?(request: PlaybackRequest): Promise<string>
  // Streams with a playlist, explicit delivery information or a pre-resolved URL.
  link?(request: PlaybackRequest): Promise<Link | undefined>
  dash?(track:Local,limit:number,purpose:Purpose,signal:AbortSignal):Promise<import('../media/biliDash').DashPlan | undefined>
}
