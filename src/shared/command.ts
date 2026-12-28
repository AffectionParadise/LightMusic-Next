import type { Picture, Scene } from './appearance'
import type { LxCommand, Prefs, TagPatch } from './model'
import type { AudioLevel } from './quality'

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
  | { type: 'fmRecord'; id: string } // 空 ID 表示停止当前录制。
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
  | { type: 'lxSearch'; id: string; query: string; token: string }
  | { type: 'lxSearchCancel'; token: string }
  | { type: 'lxPlay'; token: string; key: string }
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
export type TrackTool = 'comments' | 'sheets' | 'mv' | 'info' | 'style' | 'style:current'
