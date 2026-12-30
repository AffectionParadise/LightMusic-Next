import type { Local } from '../../shared/model'
import type { AudioLevel, MediaQuality } from '../../shared/quality'
import type { Context, Results } from '../catalogue/catalogue'
import type { AudioList } from '../media/meManifest'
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
  // 同一次授权中可独立比较的编码，不能当作同文件镜像跨档续传。
  alternateEncoding?: string[]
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
  // 记录适配器因空地址已尝试的档位，核验实际音质后不重复请求。
  attempted?: Set<AudioLevel>
  purpose: Purpose
  backups: string[]
  // 此处是对应版本的整文件校验值，不能用网址令牌代替。
  confirmChecksum?: (value: unknown) => void
  // 只有能跟踪传输的流处理路径才能继续核验完整文件。
  confirmRecording?: (seconds: number, ...decisions: Record<string, unknown>[]) => void
}
// 仅内嵌播放器的来源需要查询其他已安装音源。
export type SourceFactory = (
  lookup: (id?: string) => Pick<SourceAdapter, 'lyrics' | 'songSections'> | undefined
) => SourceAdapter

export interface SourceAdapter {
  account?: import('../integrations/sourceAccount').ProviderAccount
  clearCatalogue?(): void
  search(q: string, page: number, signal: AbortSignal, categoryId?: string): Promise<Local[]>
  // 先在一份限量响应中匹配，再按界面分页。
  searchCandidates?(q: string, signal: AbortSignal): Promise<Local[]>
  searchPage?(q: string, page: number, signal: AbortSignal): Promise<Results>
  program?(id: string, signal: AbortSignal): Promise<Local[]>
  decode?(data: unknown): Local[]
  enrich?(tracks: Local[], signal: AbortSignal, full?: boolean): Promise<void>
  completeTrack?(track: Local, detail: Record<string, unknown>): void
  artistVideo?(row: Record<string, unknown>, artist: string): Local[]
  linkedVideo?(video: Local, purpose: Purpose, signal: AbortSignal): Promise<Local>
  hints?(kind: 'trends' | 'suggest', term: string, signal: AbortSignal): Promise<string[]>
  userProfile?(id: string, signal: AbortSignal): Promise<import('../../shared/playlist').PlaylistInfo>
  playlistInfo?(id: string, signal: AbortSignal): Promise<import('../../shared/playlist').PlaylistInfo> | undefined
  albumFields?(
    term: string,
    signal: AbortSignal
  ): Promise<import('../catalogue/collectionInfo').AlbumFields | undefined>
  // 来源用这些页面替代通用资料或搜索处理。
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
  // 包含播放列表、明确交付信息或预解析地址的媒体流。
  link?(request: PlaybackRequest): Promise<Link | undefined>
  dash?(track:Local,limit:number,purpose:Purpose,signal:AbortSignal):Promise<import('../media/biliDash').DashPlan | undefined>
}
