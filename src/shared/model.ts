import { desktopDefaults, type Windowing } from './desktop'
import { miniDisplayDefaults } from './windowOptions'
import { graphicsDefaults } from './graphics'
import { developerDefaults } from './developer'
import type { AudioLevel } from './quality'
import { shortcuts } from './keys'
import { sound } from './effects'
import { ddcDefaults } from './ddc'
import { acousticDefaults } from './listening'
import type { BarStyle, Picture, Scene } from './appearance'
import type { Entry } from '../core/queue'
import type { Line } from '../core/lyrics'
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
export const spectrumDefaults = {
  spectrum: true,
  spectrumType: 'ground',
  spectrumMax: 10000,
  spectrumStep: 6,
  spectrumResponse: 'balanced',
  spectrumGradient: true,
  spectrumPeak: false,
  spectrumAlpha: 60,
  spectrumFps: 0
}
export const miniDefaults = {
  ...miniDisplayDefaults,
  miniTop: true,
  miniCompatibility: false,
  miniEdge: 'free',
  miniPosition: 500,
  miniWidth: 460,
  miniHide: true,
  miniHideDelay: 500,
  miniPeekSize: 10,
  miniLyric: true,
  islandLyricOnly: false,
  islandLyricAlign: 'left',
  islandLyricBackground: true,
  islandLyricSize: 13,
  miniLyricSize: 12,
  miniVolumeStep: 5,
  miniQueueRows: 5
}
import { regularDefaults } from './regularAppearance'
import { playerChoices, type LookupReport } from './playerChoices'
import { foliaDisplayDefaults } from './foliaPresentation'
export const defaults = {
  ...playerChoices,
  regularLook: regularDefaults,
  volume: 0.55,
  playQuality: 320000 as AudioLevel,
  preferLossless: false,
  downloadQuality: 320000 as AudioLevel,
  mvQuality: 720,
  mvDownloadQuality: 1080,
  mute: false,
  mode: 103,
  speed: 1,
  theme: 'default',
  style: 'normal',
  foliaRandom: false,
  foliaDisplay: foliaDisplayDefaults,
  foliaAutoHide: false,
  foliaBeatPulse: false,
  foliaAnalysis: false as boolean | 'cached',
  offset: 0,
  ...spectrumDefaults,
  powerSave: false,
  ...desktopDefaults,
  ...graphicsDefaults,
  ...developerDefaults,
  deskShade: 0,
  recursive: false,
  minimum: 0,
  compact: false,
  reduce: false,
  reduceListMotion: false,
  language: 'zh',
  languageSystem: false,
  autoCheckUpdates: true,
  autoDownloadUpdates: false,
  updateChannel: 'stable' as import('./update').UpdateChannel,
  updateReminder: '',
  showTabText: true,
  scratchHandle: 'off',
  scratchPosition: 50,
  showSongPlays: true,
  annualTabEnabled: true,
  recommendTabEnabled: true,
  rankTabEnabled: false,
  playlistTabEnabled: false,
  albumTabEnabled: false,
  artistTabEnabled: false,
  radioTabEnabled: false,
  mvTabEnabled: false,
  userTabEnabled: false,
  smoothPause: false,
  pauseFadeMs: 75,
  resumeFadeMs: 110,
  stopFadeMs: 200,
  transcodeFallback: true,
  queuePlacement: 'append',
  shuffleRoundNoRepeat: true,
  preventDisplaySleep: false,
  voiceInputPause: false,
  adaptiveMix: false,
  mixRing: false,
  mixCard: false,
  fadeStop: false,
  keepEffects: true,
  windowSize: 'default',
  uiFont: 'system',
  lyricFont: 'inherit',
  deskReturnMotion: true,
  fontSize: 28,
  follow: 5,
  remaining: false,
  lock: false,
  deskSize: 32,
  deskMode: 'single',
  opacity: 95,
  ...miniDefaults,
  showSeekButtons: false,
  showSongSections: true,
  showSectionSeek: true,
  showChorus: true,
  autoDetectChorus: true,
  chorusAudio: true,
  preAnalyzeChorus: true,
  showSheetButton: false,
  deskTop: true,
  historyLimit: 500,
  historyEnabled: true,
  historyReports: true,
  historyPrivate: false,
  historyDays: 0,
  historySkip: 10,
  historyShowSkips: true,
  searchLimit: 30,
  close: 'ask',
  ...sound,
  ...acousticDefaults,
  ...ddcDefaults,
  ...shortcuts,
  commandKeys: {} as import('./commandKeys').CommandKeys,
  material: 'none',
  playerMaterial: 'follow',
  glassTint: 125,
  barStyle: 'frosted' as BarStyle,
  barGlass: 1,
  readable: true,
  spectrumColor: 'follow',
  foliaColor: 'theme',
  foliaProfiles: {} as import('./effectProfiles').EffectProfiles,
  tuneCharacter: 'original',
  tuneScene: 'auto',
  tuneKeywordColors: true,
  tuneKeywords: '爱，梦，星，光，海，love，dream，star，light，sea',
  desktopIndependent: false,
  desktopText: '#f2f5fa',
  desktopAccent: '#83b9ff',
  appearanceMode: 'theme',
  blendCover: false,
  followOS: false,
  coverAccent: false,
  proxy: '',
  cacheLimit: 512,
  streamCacheLimit: -1, // 未单独指定预算时沿用共享上限。
  cachePolicy: 'trim',
  blur: 45,
  videoBackdrop: false,
  backdropFit: 'cover',
  backdropOpacity: 35,
  shade: 0,
  device: '',
  nativeDevice: '',
  lowLatency: false,
  resampleQuality: 4,
  output: 'browser',
  depth: 'auto',
  savePosition: true,
  sort: '',
  desc: false,
  downloadLyrics: true,
  embedLyrics: false,
  downloadLyricTracks: true,
  verbatimTimeline: true,
  lyricLrcCopy: false,
  wordByWord: true,
  simulateLyrics: true,
  traditionalLyric: false,
  translation: true,
  romaji: false,
  furigana: false,
  onlineLyrics: true,
  localLyricsPriority: 'local',
  fillTitle: false,
  fillArtist: false,
  fillAlbum: false,
  fillCover: false,
  script: 'original',
  downloadPattern: '{artist} - {title}',
  customTemplate: '{title} [{id}]',
  duplicate: 'rename',
  concurrency: 2,
  downloadLimit: 0,
  downloadCompact: false,
  downloadPreview: false,
  downloadAfter: 'none',
  downloadReserve: 100,
  videoVolume: 0.6,
  subtitleOffset: 0,
  subtitleSize: 22,
  javaResolvers: true,
  autoSwitch: true,
  autoUpgrade: true,
  downloadSwitch: false,
  downloadSwitchAudioOnly: false,
  suggest: true,
  skipFailed: true,
  connectionRetries: 2,
  videoMode: 'stop',
  resumeVideo: true,
  videoSpeed: 1,
  seekStep: 5,
  videoSeek: 5,
  videoRemaining: false,
  separateVideoVolume: true,
  videoHideMs: 2400,
  pipLock: true,
  pipSnap: true,
  rememberPip: true,
  skipLimit: 3,
  doubleClick: 'source',
  preload: true,
  autoResume: false,
  startup: 'restore',
  volumeMode: 'last',
  fixedVolume: 0.9,
  rememberWindow: true,
  rememberLibraryPage: true,
  fixedPage: '',
  fixedSource: '',
  fixedSection: '',
  rememberTabs: true,
  rememberFilters: true,
  rememberScroll: true,
  rememberDetails: false,
  rememberSettings: true,
  rememberCommandGroup: false,
  rememberSearchText: false,
  rememberFilterText: false,
  privateBrowsing: true,
  showMotto: false,
  rememberSort: true,
  rememberSources: true,
  defaultSource: 'ALL',
  hotSearch: true,
  hotSearchColumns: 2 as 2 | 3,
  shortcutsOn: true,
  queueKeepOpen: false,
  lyricAlign: 'left',
  deskAlign: 'center',
  deskSimulate: true,
  deskCountdown: false,
  deskTitle: false,
  hideDeskVideo: true,
  deskBackground: 'clear',
  immersiveCover: false,
  coverBounce: true,
  coverTilt: false,
  shadow: true,
  corners: 'normal',
  wheelStep: 200,
  mediaTimeout: 15,
  bufferMiB: 4,
  bufferSeconds: 0,
  preloadSeconds: 30,
  restoreOutput: true,
  pauseOnDisconnect: false,
  rememberLongMedia: true,
  privateControls: false,
  highContrastCaptions: false,
  memoryReplay: true,
  lyricMemory: false,
  diskCache: false,
  pageSize: 50,
  commentPageSize: 30,
  transition: 'normal',
  mixStyle: 'balanced',
  mixMax: 32,
  mixStretch: true,
  mixGlide: true,
  mixDeviation: 6,
  mixVocals: true,
  mixStems: false,
  mixRoll: 0,
  mixNeural: true,
  mixNeuralAuto: false,
  mixProtect: true,
  mixBass: true,
  mixLevel: true,
  mixTail: true,
  mixSkipIntro: false,
  mixAlbum: true,
  mixGpu: true,
  mixAdapter: '',
  mixSuspend: false,
  mixMirror: 'https://hf-mirror.com',
  mixThreads: 3,
  mixBeatModel: false,
  mixKeyModel: false,
  mixVocalModel: false,
  crossfadeSeconds: 5,
  crossfadeCurve: 'power',
  videoFocus: false,
  videoOnly: false
}
export type Prefs = typeof defaults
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
  mixDevices?: import('../core/autoMix').MixDevice[]
  mixFolder?: string
  styleTempo?: import('./foliaDirector').TempoState
  foliaScan?: import('../core/foliaAnalysis').FoliaScan
  mixFiles?: number[]
  mixInstall?: {
    speed?: number
    state: 'downloading' | 'error' | 'done' | 'invalid'
    file: string
    received: number
    total: number
  }
  autoMix?: import('../core/autoMix').MixView
  repeatFade?: { session: number; key: string; duration: number; offset: number }
  // 队列自然前进，含无法复用预加载解码器的情况。
  autoAdvanceFrom?: number
  transitionFrom?: number
  // 同一 WASAPI 音频图持续运行时可跨多首歌曲。
  pcmSession?: number
  readingDictionary?: string
  songReadings?: import('../core/japanese').SongReadings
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
  navigation?: import("../core/libraryPage").LibraryPage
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
  favoriteMeta?: import('../core/favorites').FavoriteMeta
  favoriteViews?: import('../core/favorites').FavoriteView
  favoriteNotice?: import('../core/favorites').FavoriteNotice
  favoriteReplay?: { ids: string[]; revision?: number }
  themeStars: string[]
  themeRecent: string[]
  themeArchive: string[]
  themes: import('../core/theme').Theme[]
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
  queueView?: import('../core/queue').QueueView
  canUndo: boolean
  island?: boolean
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
export type Clock = { session: number; time: number; duration: number; bins: number[]; peak: number; live?: boolean; buffering?: boolean }
export type TagPatch = Partial<Record<import('./tags').TagField | 'cover', string>>
export type LxCommand =
  | { type: 'lxSelect' | 'lxDelete' | 'lxVerify'; id: string }
  | { type: 'lxRemove' | 'lxToggle' | 'lxCancel' }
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
