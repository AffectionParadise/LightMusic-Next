import { type Windowing } from './desktop'
import { sound } from './effects'
import type { Picture, Scene } from './appearance'
import type { Entry, QueueView } from './queue'
import type { Line } from './lyricLine'
export const entityKey = (t: Pick<Entity, 'kind' | 'id' | 'source'>) =>
  (t.source && t.source !== 'NC' ? t.source + '-' : '') + t.kind + '-' + t.id
export type GalleryPhoto = { src: string; title: string }
export type Entity = {
  kgGlobalId?: string
  plays?: number
  trackCount?: number
  albumCount?: number
  mvCount?: number
  description?: string
  /** 目录卡片使用的短样本，仅供展示且已由来源验证。 */
  preview?: string[]
  published?: string
  creatorId?: string
  userStats?: { gender?: 'male' | 'female'; fans?: number; following?: number; works?: number }
  suggestion?: boolean
  catalogueMatch?: boolean
  source?: string
  kind: 'playlist' | 'rank' | 'album' | 'artist' | 'user' | 'radio'
  id: string
  name: string
  by: string
  image?: string
}
// 仅用于搜索上下文，禁止用摘录替换播放时的同步歌词。
export type LyricHit = { text: string; ranges: [number, number][] }
export type ChartPosition = { rank: number; change?: number; value?: number; period: string }
export type CatalogueTrack = Track & { lyricHit?: LyricHit; chart?: ChartPosition }
export type Track = {
  folder?: string
  folderId?: string
  libraryGroup?: import('./localLibrary').LibraryGrouping
  folderRoot?: string
  addedAt?: number
  artists?: string[]
  trackNo?: number
  trackTotal?: number
  discNo?: number
  discTotal?: number
  composer?: string
  rating?: number
  coverSource?: 'embedded'|'folder'|'file'|'online'|'manual'
  displayFields?: import('./tags').DisplayFields
  displayRevision?: string
  displayBase?: import('./tags').DisplayFields
  albumArtist?: string
  version?: string
  year?: number
  chapterCount?:number
  matchedFields?: (keyof import('./localLibrary').LocalMatch)[]
  localLyricChoice?: 'sidecar' | 'embedded' | 'online'
  unavailable?: 'missing'|'denied'|'offline'|'other'
  lyricKind?: 'sidecar' | 'embedded' | 'both' | 'none'
  filename?: string
  tagTitle?: string
  bytes?: number
  created?: number
  modified?: number
  accessed?: number
  id: string
  title: string
  artist: string
  album: string
  duration: number
  format: string
  cover?: string
  missing?: boolean
  source?: string
  video?: boolean
  resourceId?: string
  mvId?: string
  videoPublished?: string
  plays?: number
  videoPlays?: number
  commentId?: string
  programId?: string
  listenerCount?: number
  releaseId?: string
  credits?: { id?: string; name: string }[]
  noDownload?: boolean
  restricted?: boolean
  restrictionHint?: 'login'
  suggestion?: boolean
  catalogueMatch?: boolean
  replayGain?: number
  albumGain?: number
  trackPeak?: number
  albumPeak?: number
  bpm?: number
  musicalKey?: string
  genre?: string
  energy?: number
  sampleRate?: number
  bitrate?: number
  bitDepth?: number
  lossless?: boolean
  qualityType?: number
  lastQuality?: string
  channels?: number
}
export type Local = Track & {
  foliaRef?: { providerId?: string; mediaId: string; variant?: string }
  localMatch?: import('./localLibrary').LocalMatch
  /** 仅保存经核实的网易云匹配 ID，远程歌词内容不入库。 */
  localLyricMatchId?: string
  fingerprint?: {sample:string;volume?:string}
  episodeReceipt?:{sha256:string;finished?:number}
  playbackNotes?: import('./playbackTools').PlaybackNotes
  chapters?: import('./playbackTools').Mark[]
  coverChecked?: boolean
  qualityChecked?: boolean
  containerChecked?: boolean // 避免反复探测旧曲库里确实不足一秒的片段。
  path?: string
  remote?: Record<string, unknown>
  lyric?: string
  translation?: string
  /** 只供本地歌词解码与离线导出使用，保留内嵌标签各自的原始时间。 */
  embeddedTracks?: { translation?: string; roman?: string; kana?: string }
}
// 保留旧分组供 Java 备份往返，各歌单能力一致。
export type List = {
  id: string
  title: string
  ids: string[]
  kind: 'local' | 'collection'
  /** 仅用于手动关联的本地歌单，不保存会话或远程网址。 */
  origin?: import('./playlist').PlaylistOrigin
  /** 只记录暂存区新增项，旧列表无时间记录。 */
  jotted?: Record<string, { at: number; origin?: string }>
}
export type DownloadBatch = {
  revision: number
  sequence: number
  updates: Pick<Job, 'id' | 'bytes' | 'total' | 'speed'>[]
}
export type Job = import('./downloadCenter').DownloadInfo & {
  id: string
  matchOnly?: boolean
  higherPlaybackQuality?: string
  tagWarning?: boolean
  actualSource?: string
  speed?: number
  actualQuality?: string
  reason?: string
  trackId?: string
  kind?: 'lyrics' | 'music' | 'video'
  fileName?: string
  previousName?: string
  format?: string
  lyricFormat?: string
  // 只包含当前任务实际发布的配套文件，相对于最终文件主名记录。
  lyricFiles?: { suffix: string; bytes: number; sha256: string }[]
  title: string
  state: string
  bytes: number
  total: number
}
import { type LookupReport } from './playerChoices'
import { defaults, type Prefs } from './preferences'
export { spectrumDefaults, miniDefaults, defaults, type Prefs } from './preferences'
export type StageProbeResult = {
  passes: number
  models: string[]
  backend?: string
  failed: boolean
  memory?: import('./stageMeasurement').StageMemory
}
export type LxPlayback = { name: string; used: boolean; httpStatus?: number }
export type State = {
  shortcutFailures?: string[]
  shortcutReceived?: string[]
  home?:import('./home').HomeView
  podcasts?: import('./podcast').PodcastView
  stopping?: boolean
  loadingLyrics?: boolean
  preparingReadings?: boolean
  lyricLookup?: LookupReport
  lyricProvider?: string
  nextKey?: string
  mixDevices?: import('./autoMix').MixDevice[]
  mixFolder?: string
  styleTempo?: import('./foliaDirector').TempoState
  foliaScan?: import('./foliaAnalysis').FoliaScan
  mixFiles?: number[]
  mixInstall?: {
    speed?: number
    state: 'downloading' | 'error' | 'done' | 'invalid'
    file: string
    received: number
    total: number
  }
  autoMix?: import('./autoMix').MixView
  repeatFade?: { session: number; key: string; duration: number; offset: number }
  // 队列自然前进，含无法复用预加载解码器的情况。
  autoAdvanceFrom?: number
  transitionFrom?: number
  // 同一 WASAPI 音频图持续运行时可跨多首歌曲。
  pcmSession?: number
  readingDictionary?: string
  songReadings?: import('./lyricLine').SongReadings
  nativeOutput?: boolean
  voiceStatus?: 'waiting' | 'paused' | 'unavailable'
  displayAwake?: boolean
  startupGpu?: string
  startupGpuOverride?: boolean
  gpuSaveFailed?: boolean
  softwareGraphics?: boolean
  lyricFormat?: string
  lyricGraphic?: number
  videoBackdropFile?: { id: string; name: string }
  lxPlayback?: LxPlayback
  lxSources?: {
    id: string
    name: string
    version: string
    providers: string[]
    author: string
    description: string
    qualities: Record<string, string[]>
    extension?: {
      format: 'MusicFree' | 'Ceru v2' | 'Ceru v3' | 'Baka V2' | 'MyGo'
      identity: string
      resolver: boolean
      search: boolean
      qualities: string[]
    }
    selected: boolean
    enabled: boolean
  }[]
  lxSource?: { name: string; version: string; providers: string[]; enabled: boolean }
  maximized?: boolean
  materialActive: boolean
  playerSurface?: 'transparent' | 'acrylic' | 'restart' | 'unavailable'
  mediaBackend?: 'chromium' | 'starting' | 'native' | 'failed'
  startupSmtc?: boolean
  smtcSaveFailed?: boolean
  dark: boolean
  appVersion?: string
  updateMessage: string
  updateFeedback?: {
    id: number
    kind: 'loading' | 'prompt' | 'info' | 'success' | 'error'
    manual: boolean
    time: number
    percent?: number
    transfer?: import('./update').UpdateTransfer
    interrupted?: boolean
    reminder?: boolean
  }
  wallpaperEnabled: boolean
  playlistSync?: { key: string; list?: string }
  mainClickThrough?: boolean
  windowing?: Windowing
  wallpaper: string
  scenes: Partial<Record<Scene, Picture>>
  designs: { name: string; value: Picture }[]
  navigation?: import("./libraryCommands").LibraryPage
  libraryRevision?: number
  catalogRoots: { id: string; name: string }[]
  presets: { name: string; values: typeof sound; eqOnly?: boolean; legacyName?: string }[]
  deferred?: boolean
  fmRecording?: import('./ximalaya').FmRecording
  mePlayback?: 'loading' | 'ready'
  deviceEffects?: import('./deviceEffects').DeviceEffectsView
  outputInfo?: string
  outputFallback?: boolean
  deviceMissing?: boolean
  embeddedSource?: string
  actualSource?: string
  handoff?: string
  actualRecording?: Track
  songSections?: import('./songSections').SongSection[]
  actualQuality?: string
  biliDelivery?: import('./bili').BiliDelivery
  tools?: import('./playbackTools').PlaybackTools
  partial: string[]
  partialPages?: Record<string, number[]>
  favorites: Entity[]
  favoriteMeta?: import('./libraryCommands').FavoriteMeta
  favoriteViews?: import('./libraryCommands').FavoriteView
  favoriteNotice?: import('./libraryCommands').FavoriteNotice
  favoriteReplay?: { ids: string[]; revision?: number }
  themeStars: string[]
  themeRecent: string[]
  themeArchive: string[]
  themes: import('./theme').Theme[]
  tracks: Record<string, Track>
  lists: List[]
  history: string[]
  historyRevision?: number
  historyAccountRevision?: number
  privateSession?: boolean
  privateTrack?: boolean
  obsCoverRequested?: boolean
  queue: Entry[]
  current: string
  prefs: Prefs
  session: number
  startedSession?: number
  lastMigration?: { revision: number; list?: string; target?: string }
  playing: boolean
  lines: Line[]
  lyricDocument?: number
  lyricRevision?: number
  time: number
  duration: number
  error: string
  playbackErrorId?: string
  queueView?: QueueView
  canUndo: boolean
  island?: boolean
  islandOnline?: boolean
  islandPosition?: import('./island').IslandPreferences
  desktop: boolean
  mini: boolean
  downloadDestination?: string
  videoDestination?: string
  jobs: Job[]
  downloadRevision?: number
  performanceSequence?: number
  downloadFree?:number
  downloadsUndo?:number
  styleStars: string[]
  styleRecent: string[]
  catalogSearches: Record<string, string[]>
  sourceMemory: Record<string, string>
  searches: string[]
  next?: string
}
export const empty = (): State => ({
  materialActive: false,
  dark: true,
  updateMessage: '',
  wallpaperEnabled: false,
  wallpaper: '',
  scenes: {},
  designs: [],
  presets: [],
  catalogRoots: [],
  partial: [],
  favorites: [],
  themeStars: [],
  themeRecent: [],
  themeArchive: [],
  themes: [],
  tracks: {},
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ],
  history: [],
  queue: [],
  current: '',
  prefs: { ...defaults },
  session: 0,
  playing: false,
  lines: [],
  time: 0,
  duration: 0,
  error: '',
  canUndo: false,
  desktop: false,
  mini: false,
  jobs: [],
  styleStars: [],
  styleRecent: [],
  catalogSearches: {},
  sourceMemory: {},
  searches: []
})
export type Clock = {
  session: number
  time: number
  duration: number
  bins: number[]
  sampleRate?: number
  /** 当前会话的窗口频谱序号。旧版和外部时钟可以省略。 */
  spectrumFrameId?: number
  peak: number
  live?: boolean
  buffering?: boolean
}
export type TagPatch = Partial<Record<import('./tags').TagField | 'cover', string>>
export type LxBatchResult = { saved: number; failed?: { id: string; error: string }[]; cancelled?: boolean }
export type LxCommand =
  | { type: 'lxBatchVerify'; ids: string[]; token: string }
  | { type: 'lxBatchExport'; ids: string[] }
  | { type: 'lxBatchDelete'; ids: string[]; active: string | null }
  | { type: 'lxCancel'; token?: string }
  | { type: 'lxSelect' | 'lxDelete' | 'lxVerify'; id: string }
  | { type: 'lxRemove' | 'lxToggle' }
  | { type: 'lxImport'; feedback?: boolean; activate?: boolean }
  | { type: 'lxImportUrl'; url: string; feedback?: boolean; activate?: boolean }
  | { type: 'lxExport'; feedback?: boolean; id?: string }

// 旧入口继续导出类型。命令和桥接契约不加载进程实现。
export type { Command, TrackTool } from './command'
export type { Bridge, DeveloperInfo } from './bridge'

export const active = (s: State) => s.tracks[s.queue.find((e) => e.key === s.current)?.id ?? '']
export const trackByline = (t: Track) =>
  [t.artist, t.video && t.album === 'MV' ? '' : t.album].filter(Boolean).join(' · ')
// 已播放位置为零具有实际含义，来源也可能用零表示时长未知。
export const duration = (t: number) => (t > 0 ? timestamp(t) : '--:--')
export const timestamp = (t: number) =>
  Number.isFinite(t) && t >= 0
    ? Math.floor(t / 60)
        .toString()
        .padStart(2, '0') +
      ':' +
      Math.floor(t % 60)
        .toString()
        .padStart(2, '0')
    : '--:--'
export const frequencies = [29, 59, 119, 237, 474, 947, 1895, 3790, 7579, 15159]
