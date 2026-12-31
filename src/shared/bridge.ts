import type { Command, TrackTool } from './command'
import type { DdcReply, DdcRequest } from './ddc'
import type { Recording, RecordAction, RecordPage } from './developer'
import type { CatalogueTrack, Clock, DownloadBatch, Entity, GalleryPhoto, StageProbeResult, State, Track } from './model'
import type { SourceProbe } from './quality'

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
  desk: (event: import('./windowOptions').DeskAction) => void
  onMiniLayout: (cb: (layout: import('./windowOptions').MiniLayout) => void) => () => void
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
  onLxProgress?: (cb: (event: { token: string; id: string }) => void) => () => void
  onDownloadProgress?: (cb: (batch: DownloadBatch) => void) => () => void
  onQueueUpdate: (cb: (state: import('./queueTransfer').QueueUpdate) => void) => () => void
  exportV4a: (options: import('./v4aExport').V4aExport) => Promise<boolean>
  deviceEffects: (request: import('./deviceEffects').DeviceEffectsRequest) => Promise<boolean>
  ddcLibrary: (request: DdcRequest) => Promise<DdcReply>
  historyPage: (offset: number) => Promise<import('./playHistory').HistoryPage>
  historyPageText: (offset: number) => Promise<string>
  listeningReport: (
    query: number | import('./listeningReport').Query,
    scope?: import('./playHistory').HistoryScope,
    details?: boolean,
    library?: boolean
  ) => Promise<import('./listeningReport').ListeningReport>
  saveListeningPoster: (range: import('./listeningReport').Span, data: Uint8Array) => Promise<boolean>
  outputEvent: (event: 'missing' | 'restored' | 'default' | 'failed' | 'retry', preference: string) => void
  strokeModels: () => Promise<Uint8Array[] | undefined>
  stemWindow: (session: number, index: number, native?: boolean, shift?: number) => Promise<
    { weights?: Uint8Array; count: number } | import('./foliaAnalysis').StemInput |
    import('./foliaAnalysis').MixBlock | undefined>
  foliaWindow: (job: string, index: number, summary?: import('./foliaAnalysis').StemSummary | null) => Promise<import('./foliaAnalysis').StemInput | undefined>
  mixWindow: (session: number, key: string, stamp: string) => Promise<import('./autoMix').NeuralWindow | undefined>
  stageProbe: (token: string, start: boolean) => Promise<boolean | StageProbeResult | undefined>
  chooseVideoBackdrop: (remove: boolean) => Promise<'ok' | 'cancel' | 'error'>
  lyricMovie: (request: import('./lyricMovie').MovieRequest) => Promise<import('./lyricMovie').MovieStatus>
  pvEditor: (request: import('./pvEditor').PvRequest) => Promise<import('./pvEditor').PvResponse>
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
      artistMid?: string
      failed?: string[]
      categories?: string[]
      kg?: import('./kugou').KugouDetails
      xm?: import('./ximalaya').XmDetails
      ncGap?: { positions: number[]; unlisted: number }
      photos?: GalleryPhoto[]
    } & import('./comments').CommentPage
  >
  search: (q: string, source: string, page: number, retry?: boolean) => Promise<Track[]>
  guideImport: (source: 'files' | 'folder' | File[]) => Promise<ImportOutcome>
  drop: (files: File[], list?: string) => Promise<string>
}

export type ImportOutcome =
  | { kind: 'cancelled' | 'empty' | 'failed' | 'listMissing' }
  | { kind: 'imported'; added: number; updated: number; candidateId?: string }
