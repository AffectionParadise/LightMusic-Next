import { desktopDefaults, type Windowing } from './desktop'
import { miniDisplayDefaults } from './windowOptions'
import { graphicsDefaults } from './graphics'
import { developerDefaults, type Recording, type RecordAction, type RecordPage } from './developer'
import type { AudioLevel, SourceProbe } from './quality'
import { shortcuts } from './keys'
import { sound } from './effects'
import { ddcDefaults, type DdcRequest, type DdcReply } from './ddc'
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
  /** A short, provider-verified sample for a directory card. */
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
// Search context only. Excerpts must never replace synced playback lyrics.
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
  /** ID only, obtained from a verified NetEase match. No remote lyric payload is persisted. */
  localLyricMatchId?: string
  fingerprint?: {sample:string;volume?:string}
  episodeReceipt?:{sha256:string;finished?:number}
  playbackNotes?: import('./playbackTools').PlaybackNotes
  chapters?: import('./playbackTools').Mark[]
  coverChecked?: boolean
  qualityChecked?: boolean
  containerChecked?: boolean // Avoid repeatedly probing genuine sub-second clips from old libraries.
  path?: string
  remote?: Record<string, unknown>
  lyric?: string
  translation?: string
}
// Keep the legacy bucket for Java backup round trips. All playlists have the same capabilities.
export type List = {
  id: string
  title: string
  ids: string[]
  kind: 'local' | 'collection'
  /** Only for a manually linked local playlist. No session or remote URL is stored. */
  origin?: import('./playlist').PlaylistOrigin
  /** Only for new scratchpad additions. Older lists have no recorded times. */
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
  // Only companion files actually published by this job, relative to its final stem.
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
  streamCacheLimit: -1, // Follow the shared limit until a separate budget is requested.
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
  // Natural queue advance, including when no preloaded decoder can be reused.
  autoAdvanceFrom?: number
  transitionFrom?: number
  // May span several songs when the same WASAPI graph is still running.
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
  | { type: 'lxRemove' | 'lxToggle' }
  | { type: 'lxImport'; feedback?: boolean; activate?: boolean }
  | { type: 'lxImportUrl'; url: string; feedback?: boolean; activate?: boolean }
  | { type: 'lxExport'; feedback?: boolean; id?: string }
export type Command =
  | {type:'foliaSync';action:'read'|'write'|'download'|'upload'|'downloadAll'|'writeMerged'|'restoreServer'}
  | import('./portable').TransferCommand
  | { type: 'graphicsAdapter' }
  | { type: 'islandPosition'; action: import('./island').IslandSetting }
  | import('../core/queueEdits').QueueCommand
  | { type:'clearMemoryRecords';kind:'source';source:string }
  | { type:'clearMemoryRecords';kind:'lyrics'|'playlists'|'mix' }
  | { type: 'clearStorage'; scope: import('./storage').CacheScope }
  | { type:'mixFile'; action:'get'|'trash'; model:0|1|2|4|5 }
  | { type: 'mixModels'; action: 'official' | 'mirror' | 'cancel' | 'choose' | 'default' | 'import' | 'download' | 'copy' }
  | { type: 'storageReport' | 'openMixModels' | 'openCacheFolder' | 'exportDisplay' | 'importDisplay' }
  | { type: 'clearBrowsing'; scope: 'all' | 'navigation' | 'sources' | 'favorites' }
  | { type:'libraryPage'; navigation: import('../core/libraryPage').LibraryPage }
  | { type:'motto' }
  | { type: 'saveImage'; src: string }
  | import('./localLibrary').LocalCommand
  | import('./localLibrary').MusicCareCommand
  | {type:'musicSnapshot';action:'playlist'|'export';name:string;items:string[]}
  | { type: 'playlistSync'; action: 'copy'; key: string; target: string }
  | { type: 'playlistSync'; action: 'refresh' | 'detach' | 'cancel'; key: string }
  | { type: 'playlistFile'; action: 'import' }
  | { type: 'playlistFile'; action: 'export'; list: string }
  | {type:'musicChapters';id:string}
  | { type: 'catalogRoots'; action: 'add'|'remove'|'scan'; id?: string }
  | import('./home').HomeCommand
  | { type: 'fmRecord'; id: string } // empty ID stops the active recording
  | import('./podcast').PodcastCommand
 | import('./playbackTools').CaptionCorrection
 | import('./foliaDirector').TempoResult
 | {type:'styleDirector';session:number;action:'activate'|'draw'|'detect'|'apply'}
 | {type:'measurement';session:number;lufs:number;peak:number;wave:number[];bpm?:number;musicalKey?:string}
 | {type:'albumMeasurement';session:number;lufs:number;peak:number;members:string[]}
  | import('./playbackTools').ToolCommand
  | { type: 'closeChoice'; action: 'hide' | 'mini' | 'exit'; remember: boolean }
  | { type: 'searchWebsite'; source: 'HK' | 'YY'; term: string }
  | { type: 'aboutLink'; target: 'project' | 'issues' | 'java' | 'license' | 'notices' | 'guide' }
  | { type: 'updateLink'; url: string }
  | { type: 'updateAction'; action: 'cancel' | 'clearCache' | 'history' | 'closeHistory' }
  | import('../core/lists').ListEdit
  | { type: 'files' | 'folder' | 'checkFiles'; list?: string }
  | { type: 'refreshTracks'; items: string[] }
  | { type: 'picture'; key: Scene; value?: Picture; name?: string }
  | { type: 'deleteTheme'; id: string }
  | { type:'localDisplay'; id:string; modified:number; revision?:string; fields:import('./tags').DisplayFields }
  | { type: 'tags'; ids: string[]; patch: TagPatch }
  | {
      type: 'copyTheme'
      id: string
      name: string
      background: string
      accent: string
      textPrimary: string
      lyricHighlight: string
      spectrum: string
      image: boolean
      mode: string
    }
  | {
      type: 'saveSongTheme'
      pair?: import('./foliaAi').FoliaPair
      session?: number
      track: string
      apply?: boolean
      theme: {
        name: string
        background: string
        textPrimary: string
        accent: string
        lyricHighlight: string
        spectrum: string
        mode: 'LIGHT' | 'DARK' | 'AUTO'
      }
    }
  | {
      type: 'foliaAiConfigure'
      endpoint: string
      model: string
      enabled: boolean
      provider?: import('./foliaAi').FoliaAiProvider
      autoSegmentation?: boolean
      autoTheme?: boolean
      dailyLimit?: number
      apiKey?: string
    }
  | { type: 'foliaAiStatus' }
  | { type: 'foliaAiTest' | 'foliaAiModels'; jobId?: string; probe?: import('./foliaAi').FoliaAiProbe }
  | { type: 'foliaAiClearKey' }
  | { type: 'foliaProject'; track: string; session: number; draft?: string }
  | { type: 'foliaEdit'; action: 'read' }
  | { type: 'offlineLyrics'; action: 'scan' | 'find' | 'online'; keyword: string }
  | { type: 'offlineLyrics'; action: 'cancel' | 'clear' }
  | { type: 'offlineLyrics'; action: 'select' | 'onlineSelect'; key: string }
  | { type: 'offlineLyrics'; action: 'archive'; scope: 'local' | 'queue' }
  | { type: 'foliaEdit'; action: 'write'; document: string }
  | { type: 'foliaEdit'; action: 'preview'; document: string; track: string; session: number }
  | { type: 'saveLyricSegments'; track: string; session: number; rows: import('./lyricSegmentation').LyricSegmentRow[] }
  | { type: 'foliaAiCancel'; jobId: string }
  | { type: 'foliaAiGenerate'; task: import('./foliaAi').FoliaAiTask; track: string; jobId?: string; session: number; auto?: boolean }
  | import('./downloadCenter').CenterRequest
  | import('./downloadCenter').DirectoryRequest
  | { type: 'playDirectory'; key: string }
  | import('./downloadCenter').QueueRequest
  | { type: 'manageJobs'; action: import('./download').JobAction; jobIds?: string[] }
  | import('./playHistory').HistoryAction
  | { type: 'forgetSearch'; kind: string; term: string }
  | import('../core/favorites').FavoriteCommand
  | { type: 'favorite'; key: string; value?: boolean }
  | {
      type: 'play' | 'append' | 'insert' | 'unqueue' | 'remove' | 'recycle' | 'like' | 'addTo' | 'jot' | 'reorder'
      ids: string[]
      list?: string
      index?: number
      doubleClick?: boolean
      value?: boolean
      position?: number
      origin?: string
      session?: number
    }
  | { type: 'mainClickThrough'; enabled: boolean }
  | { type: 'miniMenu'; panel: import('../core/mini').MiniPanel | null }
  | { type: 'miniAction'; action: TrackTool | 'download' | 'quit' | 'sleepTimer' | 'movie' }
  | { type: 'trackCredit'; session: number; id: string; slot: number; entry?: string }
  | {
      type:
        | 'toggle'
        | 'stop'
        | 'next'
        | 'previous'
        | 'undo'
        | 'reverse'
        | 'dedupe'
        | 'clear'
        | 'clearHistory'
        | 'clearSearch'
        | 'island'
        | 'mini'
        | 'desktop'
        | 'main'
        | 'musicAccounts'
        | 'fullscreen'
        | 'wallpaperMode'
        | 'min'
        | 'max'
        | 'quit'
        | 'close'
        | 'legacy'
        | 'legacyFolder'
        | 'closeVideo'
        | 'cancelProbe'
        | 'backup'
        | 'restore'
        | 'unlock'
        | 'downloadFolder'
        | 'importTheme'
        | 'themeFolder'
        | 'exportFolder'
        | 'exportTheme'
        | 'chooseFolder'
        | 'chooseVideoFolder'
        | 'videoFolder'
        | 'defaultVideoFolder'
        | 'clearJobs'
        | 'relinkFolder'
        | 'retryJobs'
        | 'recenter'
        | 'streamMetrics'
        | 'importReadings'
        | 'cacheUsage'
        | 'cacheLocation'
        | 'chooseCacheFolder'
        | 'defaultCacheFolder'
        | 'clearCache'
        | 'openLyrics'
        | 'updates'
    }
  | { type: 'fontList' | 'fontImport' | 'fontSystem' }
  | { type: 'fontDelete'; id: string }
  | LxCommand
  | { type: 'switchSource'; session: number; token: string; id: string; quality?: AudioLevel }
  | { type: 'effectProfile'; mode: string; payload: string; keywords?: string }
  | { type: 'settings'; patch: Partial<Prefs> }
  | { type: 'settingsSession'; action: 'open' | 'revert' | 'close'; id: string }
  | { type: 'resetSettingsPage'; id: string; page: import('./settingsDefaults').PreferencePage }
  | { type: 'uiZoom'; direction: -1 | 0 | 1 }
  | { type: 'volumeStep'; direction: -1 | 1; miniWheel?: true }
  | { type: 'pipewireProbe'; session: number }
  | { type: 'seek'; time: number; session: number }
  | { type: 'videoPip'; action: 'prepare'; id: string; session: number; aspect: number }
  | { type: 'videoPip'; action: 'show' | 'dismiss'; session: number }
  | { type: 'videoPip'; action: 'format'; session: number; aspect: number }
  | {
      type: 'saveReadings'
      track: string
      dictionary: string
      mode: import('../core/japanese').ReadingMode
      corrections: string
    }
  | { type: 'exportReadings'; dictionary: string }
  | { type: 'lyricGraphic'; session: number; revision: number }
  | { type: 'lyricText'; session: number }
  | { type: 'placeLyric'; session: number; revision: number; index: number; ms: number }
  | { type: 'create'; name: string; fromQueue?: boolean; pending?: boolean }
  | {
      type:
        | 'delete'
        | 'rename'
        | 'select'
        | 'reveal'
        | 'download'
        | 'downloadAlternative'
        | 'playMv'
        | 'downloadMv'
        | 'downloadLyric'
        | 'sourcePage'
        | 'relinkDownload'
        | 'showDownload'
        | 'playDownload'
        | 'cancel'
        | 'retry'
        | 'convert'
        | 'archiveTheme'
        | 'starTheme'
        | 'starStyle'
        | 'clearSection'
        | 'rememberSource'
        | 'wallpaper'
        | 'saveEffect'
        | 'dropEffect'
        | 'subtitle'
      id: string
      name?: string
    }
export type TrackTool = 'comments' | 'sheets' | 'mv' | 'info' | 'style'
export type DeveloperInfo = {
  version: string
  packaged: boolean
  platform: string
  arch: string
  electron: string
  chrome: string
  node: string
  resources: {
    icons: boolean
    themes: boolean
    updater: boolean
    captions: boolean
    dictionary: boolean
    gstreamer?: boolean
  }
}

export type Bridge = {
  sourceAccount: (request: import('./sourceAccounts').AccountRequest) => Promise<import('./sourceAccounts').AccountResult>
  neteaseInfo: (id: string) => Promise<import('./netease').NetEaseInfo>
  neteaseMatch: (id: string, choices?: import('./netease').MatchSelection) => Promise<import('./netease').MatchStatus>
  cancelNetEase: (id: string) => void
  obsSample: (session:number, color:string)=>void
  integration: (action: import('./connections').ConnectionAction) => Promise<import('./connections').ConnectionView>
  recording: (kind: Recording, action: RecordAction, after: number) => Promise<RecordPage>
  developerInfo: () => Promise<DeveloperInfo>
  openDeveloperTools: () => Promise<void>
  openBiliDetails: (term: string, title?: string) => Promise<boolean>
  onBiliDetails: (cb: (request: { term: string; title: string } | null) => void) => () => void
  closeBiliDetails: () => Promise<boolean>
  onDecision: (cb: (request: import('./decision').DecisionRequest) => void) => () => void
  answerDecision: (token: string, answer: import('./decision').DecisionAnswer) => void
  tray: (action: import('./tray').TrayAction, value?: number, session?: number) => void
  onTray: (cb: (view: import('./tray').TrayView | null) => void) => () => void
  desk: (event: import('../core/desktop').DeskAction) => void
  onMiniLayout: (cb: (layout: import('../core/mini').MiniLayout) => void) => () => void
  onMiniFailure: (cb: (message: string) => void) => () => void
  onDeskSide: (cb: (underneath: boolean) => void) => () => void
  onCloseRequest: (cb: (hasTray: boolean) => void) => () => void
  onCommandShortcut: (cb: (id:string) => void) => () => void
  onTool: (cb: (tool: TrackTool | 'settings' | 'settings:sources' | 'settings:lyrics:movie' | 'sleepTimer') => void) => () => void
  onCredit: (cb: import('./trackCredits').VisitCredit) => () => void
  sheets: (id: string, sheet?: string) => Promise<import('./sheets').SheetResult>
  readTags: (ids: string[]) => Promise<import('./tags').TagDetails>
  findSources: (session: number, token: string, currentOnly?: boolean) => Promise<Track[]>
  inspectSource: (session: number, token: string, id: string) => Promise<SourceProbe | undefined>
  onWarmAudio: (cb: (item: { id: string; session: number; duration?: number; cancel?: boolean }) => void) => () => void
  audioWarmed: (id: string, ok: boolean) => void
  cancelSources: (token: string) => void
  captions: (revision:number) => Promise<import('./playbackTools').SubtitleRow[][]>
  initial: () => Promise<State>
  requestState: () => void
  onDownloadProgress?: (cb: (batch: DownloadBatch) => void) => () => void
  onQueueUpdate: (cb: (state: import('../core/queueTransfer').QueueUpdate) => void) => () => void
  exportV4a: (options: import('./v4aExport').V4aExport) => Promise<boolean>
  deviceEffects: (request: import('./deviceEffects').DeviceEffectsRequest) => Promise<boolean>
  ddcLibrary: (request: DdcRequest) => Promise<DdcReply>
  historyPage: (offset: number) => Promise<import('./playHistory').HistoryPage>
  historyPageText: (offset: number) => Promise<string>
  listeningReport: (
    query: number | import('../core/listeningRange').Query,
    scope?: import('./playHistory').HistoryScope,
    details?: boolean,
    library?: boolean
  ) => Promise<import('../core/listening').ListeningReport>
  saveListeningPoster: (range: import('../core/listeningRange').Span, data: Uint8Array) => Promise<boolean>
  outputEvent: (event: 'missing' | 'restored' | 'default' | 'failed' | 'retry', preference: string) => void
  strokeModels: () => Promise<Uint8Array[] | undefined>
  stemWindow: (session: number, index: number, native?: boolean, shift?: number) => Promise<
    { weights?: Uint8Array; count: number } | import('../core/foliaAnalysis').StemInput |
    import('../core/stemMixer').MixBlock | undefined>
  foliaWindow: (job: string, index: number, summary?: import('../core/foliaAnalysis').StemSummary | null) => Promise<import('../core/foliaAnalysis').StemInput | undefined>
  mixWindow: (session: number, key: string, stamp: string) => Promise<import('../core/autoMix').NeuralWindow | undefined>
  stageProbe: (token: string, start: boolean) => Promise<boolean | StageProbeResult | undefined>
  chooseVideoBackdrop: (remove: boolean) => Promise<'ok' | 'cancel' | 'error'>
  lyricMovie: (request: import('./lyricMovie').MovieRequest) => Promise<import('./lyricMovie').MovieStatus>
  endpoints: () => Promise<import('./output').Endpoint[]>
  send: (c: Command) => Promise<string>
  onState: (cb: (state: State) => void) => () => void
  onMainVisible: (cb: (visible: boolean) => void) => () => void
  onPlayerOffset: (cb: (pixels: number) => void) => () => void
  playerPage: (visible: boolean) => void
  pcm: (session: number, rate: number, bytes: Uint8Array) => void
  clock: (c: Clock) => void
  onClock: (cb: (c: Clock) => void) => () => void
  onProbe: (cb: (probe: { id: number; track?: Track }) => void) => () => void
  probed: (id: number, ok: boolean) => void
  onSeek: (cb: (p: { session: number; time: number }) => void) => () => void
  report: (session: number, event: 'ended' | 'failed' | 'started' | 'advance', error?: string, position?: number) => void
  recommendationTags: (
    kind: string,
    source: string,
    force?: boolean
  ) => Promise<{ tags: string[]; failed: string[] }>
  userInfo: (
    source: string,
    id: string,
    force?: boolean
  ) => Promise<import('./playlist').PlaylistInfo | undefined>
  cancelUserInfo: (source: string, id: string) => void
  radioInfo: (
    source: string,
    id: string,
    force?: boolean
  ) => Promise<import('./playlist').PlaylistInfo | undefined>
  cancelRadioInfo: (source: string, id: string) => void
  artistInfo: (
    source: string,
    id: string,
    force?: boolean
  ) => Promise<import('./playlist').PlaylistInfo | undefined>
  cancelArtistInfo: (source: string, id: string) => void
  rankInfo: Bridge['playlistInfo']
  cancelRankInfo: Bridge['cancelPlaylistInfo']
  chartLeaders: (key: string, retry: boolean) => Promise<import('./chartLeaders').ChartPreview>
  cancelChartLeaders: (key: string) => void
  playlistInfo: (
    source: string,
    id: string,
    force?: boolean
  ) => Promise<import('./playlist').PlaylistInfo | undefined>
  cancelPlaylistInfo: (source: string, id: string) => void
  lookup: (request: import('./lookup').SearchRequest, preview?: (value:import('./lookup').SearchPage)=>void) => Promise<import('./lookup').SearchPage>
  cancelLookup: (kind?: string) => void
  discover: (
    kind: string,
    term: string,
    page: number,
    source?: string,
    retry?: boolean,
    options?: { category?: string; tool?: boolean; fromPlayer?: boolean; commentCountOnly?: boolean },
    preview?: (songs: CatalogueTrack[]) => void
  ) => Promise<
    {
      items: Entity[]
      songs: CatalogueTrack[]
      bili?: import('./bili').BiliDetails
      album?: import('./playlist').PlaylistInfo
      failed?: string[]
      categories?: string[]
      kg?: import('./kugou').KugouDetails
      xm?: import('./ximalaya').XmDetails
      ncGap?: { positions: number[]; unlisted: number }
      photos?: GalleryPhoto[]
    } & import('./comments').CommentPage
  >
  search: (q: string, source: string, page: number, retry?: boolean) => Promise<Track[]>
  guideImport: (source: 'files' | 'folder' | File[]) => Promise<import('../core/quickStart').ImportOutcome>
  drop: (files: File[], list?: string) => Promise<string>
}
export const active = (s: State) => s.tracks[s.queue.find((e) => e.key === s.current)?.id ?? '']
export const trackByline = (t: Track) =>
  [t.artist, t.video && t.album === 'MV' ? '' : t.album].filter(Boolean).join(' · ')
// Zero is meaningful for an elapsed position, but providers also use it for an unknown length.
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
