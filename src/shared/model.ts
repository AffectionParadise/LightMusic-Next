import type { AudioLevel } from './quality'
import { shortcuts } from './keys'
import { sound } from './effects'
import type { Picture, Scene } from './appearance'
import type { Entry } from '../core/queue'
import type { Line } from '../core/lyrics'
export const entityKey = (t: Pick<Entity, 'kind' | 'id' | 'source'>) =>
  (t.source && t.source !== 'NC' ? t.source + '-' : '') + t.kind + '-' + t.id
export type GalleryPhoto = { src: string; title: string }
export type Entity = {
  suggestion?: boolean
  catalogueMatch?: boolean
  source?: string
  kind: 'playlist' | 'rank' | 'album' | 'artist' | 'user' | 'radio'
  id: string
  name: string
  by: string
  image?: string
}
export type Track = {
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
  commentId?: string
  programId?: string
  releaseId?: string
  credits?: { id?: string; name: string }[]
  noDownload?: boolean
  restricted?: boolean
  suggestion?: boolean
  catalogueMatch?: boolean
  replayGain?: number
  albumGain?: number
  sampleRate?: number
  bitrate?: number
  bitDepth?: number
  channels?: number
}
export type Local = Track & {
  coverChecked?: boolean
  path?: string
  remote?: Record<string, unknown>
  lyric?: string
  translation?: string
}
// Keep the legacy bucket for Java backup round trips. All playlists have the same capabilities.
export type List = { id: string; title: string; ids: string[]; kind: 'local' | 'collection' }
export type Job = {
  id: string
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
  spectrumPeak: false,
  spectrumAlpha: 60,
  spectrumFps: 0,
  powerSave: false
}
export const defaults = {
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
  offset: 0,
  ...spectrumDefaults,
  deskShade: 0,
  recursive: false,
  minimum: 0,
  compact: false,
  reduce: false,
  language: 'zh',
  fontSize: 28,
  follow: 5,
  remaining: false,
  lock: false,
  deskSize: 32,
  deskMode: 'single',
  opacity: 95,
  miniTop: true,
  miniEdge: 'free',
  miniPosition: 500,
  miniWidth: 460,
  showSeekButtons: false,
  showSheetButton: false,
  miniHide: true,
  miniLyric: true,
  deskTop: true,
  historyLimit: 500,
  searchLimit: 30,
  close: 'ask',
  ...sound,
  ...shortcuts,
  material: 'none',
  glassTint: 125,
  barGlass: 1,
  readable: true,
  spectrumColor: 'follow',
  foliaColor: 'theme',
  desktopIndependent: false,
  desktopText: '#f2f5fa',
  desktopAccent: '#83b9ff',
  followOS: false,
  coverAccent: false,
  proxy: '',
  cacheLimit: 512,
  clearOnExit: false,
  blur: 45,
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
  verbatimTimeline: true,
  wordByWord: true,
  simulateLyrics: true,
  traditionalLyric: false,
  translation: true,
  romaji: false,
  script: 'original',
  downloadPattern: '{artist} - {title}',
  duplicate: 'rename',
  concurrency: 2,
  videoVolume: 0.6,
  subtitleOffset: 0,
  subtitleSize: 22,
  autoSwitch: true,
  downloadSwitch: false,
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
  skipLimit: 3,
  doubleClick: 'source',
  preload: true,
  autoResume: false,
  startup: 'restore',
  volumeMode: 'last',
  fixedVolume: 0.9,
  rememberWindow: true,
  rememberSort: true,
  rememberSources: false,
  defaultSource: 'ALL',
  hotSearch: true,
  shortcutsOn: true,
  lyricAlign: 'left',
  deskAlign: 'center',
  deskSimulate: true,
  deskCountdown: false,
  deskTitle: false,
  hideDeskVideo: true,
  deskBackground: 'clear',
  coverBounce: true,
  coverTilt: false,
  shadow: true,
  corners: 'normal',
  wheelStep: 200,
  mediaTimeout: 15,
  videoOnly: false
}
export type Prefs = typeof defaults
export function lyricSubtitle(p: Prefs) {
  return p.romaji ? 'roman' : !p.translation ? 'none' : p.traditionalLyric ? 'traditional' : 'translation'
}
export function subtitlePrefs(mode: string) {
  return {
    romaji: mode === 'roman',
    translation: mode === 'translation' || mode === 'traditional',
    traditionalLyric: mode === 'traditional'
  }
}
export type State = {
  lxSource?: { name: string; version: string; providers: string[]; enabled: boolean }
  materialActive: boolean
  dark: boolean
  updateMessage: string
  wallpaper: string
  scenes: Partial<Record<Scene, Picture>>
  designs: { name: string; value: Picture }[]
  presets: { name: string; values: typeof sound }[]
  deferred?: boolean
  outputInfo?: string
  embeddedSource?: string
  actualSource?: string
  actualQuality?: string
  cues: { start: number; end: number; text: string }[]
  partial: string[]
  favorites: Entity[]
  themeStars: string[]
  themeRecent: string[]
  themeArchive: string[]
  themes: import('../core/theme').Theme[]
  tracks: Record<string, Track>
  lists: List[]
  history: string[]
  queue: Entry[]
  current: string
  prefs: Prefs
  session: number
  playing: boolean
  lines: Line[]
  time: number
  duration: number
  error: string
  canUndo: boolean
  desktop: boolean
  mini: boolean
  downloadDestination?: string
  videoDestination?: string
  jobs: Job[]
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
  wallpaper: '',
  scenes: {},
  designs: [],
  presets: [],
  cues: [],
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
export type Clock = { session: number; time: number; duration: number; bins: number[]; peak: number }
export type TagPatch = Partial<Record<import('./tags').TagField | 'cover', string>>
export type Command =
  | { type: 'aboutLink'; target: 'project' | 'issues' | 'java' | 'license' | 'notices' | 'guide' }
  | import('../core/lists').ListEdit
  | { type: 'files' | 'folder' | 'checkFiles'; list?: string }
  | { type: 'refreshTracks'; items: string[] }
  | { type: 'picture'; key: Scene; value?: Picture; name?: string }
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
  | { type: 'manageJobs'; action: import('./download').JobAction; jobIds?: string[] }
  | { type: 'favorite'; key: string }
  | {
      type: 'play' | 'append' | 'insert' | 'unqueue' | 'remove' | 'recycle' | 'like' | 'addTo' | 'reorder'
      ids: string[]
      list?: string
      index?: number
      doubleClick?: boolean
      session?: number
    }
  | { type: 'miniMenu'; panel: import('../core/mini').MiniPanel | null }
  | { type: 'miniAction'; action: TrackTool | 'download' | 'quit' }
  | {
      type:
        | 'toggle'
        | 'next'
        | 'previous'
        | 'undo'
        | 'reverse'
        | 'dedupe'
        | 'clear'
        | 'clearHistory'
        | 'clearSearch'
        | 'mini'
        | 'desktop'
        | 'main'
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
        | 'switchSource'
        | 'clearCache'
        | 'lxImport'
        | 'lxRemove'
        | 'lxToggle'
        | 'openLyrics'
        | 'updates'
    }
  | { type: 'settings'; patch: Partial<Prefs> }
  | { type: 'seek'; time: number; session: number }
  | { type: 'lyricText'; session: number }
  | { type: 'create'; name: string }
  | {
      type:
        | 'delete'
        | 'rename'
        | 'select'
        | 'reveal'
        | 'download'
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
export type Bridge = {
  tray: (action: import('./tray').TrayAction) => void
  onTray: (cb: (view: import('./tray').TrayView | null) => void) => () => void
  desk: (event: import('../core/desktop').DeskAction) => void
  onMiniLayout: (cb: (layout: import('../core/mini').MiniLayout) => void) => () => void
  onDeskSide: (cb: (underneath: boolean) => void) => () => void
  onTool: (cb: (tool: TrackTool | 'settings') => void) => () => void
  sheets: (id: string, sheet?: string) => Promise<import('./sheets').SheetResult>
  readTags: (ids: string[]) => Promise<import('./tags').TagDetails>
  initial: () => Promise<State>
  endpoints: () => Promise<import('./output').Endpoint[]>
  send: (c: Command) => Promise<string>
  onState: (cb: (state: State) => void) => () => void
  onMainVisible: (cb: (visible: boolean) => void) => () => void
  onPlayerOffset: (cb: (pixels: number) => void) => () => void
  pcm: (session: number, rate: number, bytes: Uint8Array) => void
  clock: (c: Clock) => void
  onClock: (cb: (c: Clock) => void) => () => void
  onProbe: (cb: (probe: { id: number; track?: Track }) => void) => () => void
  probed: (id: number, ok: boolean) => void
  onSeek: (cb: (p: { session: number; time: number }) => void) => () => void
  report: (session: number, event: 'ended' | 'failed' | 'started', error?: string) => void
  discover: (
    kind: string,
    term: string,
    page: number,
    source?: string,
    retry?: boolean
  ) => Promise<
    {
      items: Entity[]
      songs: Track[]
      failed?: string[]
      categories?: string[]
      photos?: GalleryPhoto[]
    } & import('./comments').CommentPage
  >
  search: (q: string, source: string, page: number, retry?: boolean) => Promise<Track[]>
  drop: (files: File[], list?: string) => Promise<string>
}
export const active = (s: State) => s.tracks[s.queue.find((e) => e.key === s.current)?.id ?? '']
export const trackByline = (t: Track) =>
  [t.artist, t.video && t.album === 'MV' ? '' : t.album].filter(Boolean).join(' · ')
export const duration = (t: number) =>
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
