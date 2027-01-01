import { connectionDefaults, type ConnectionOptions } from './connections'
import { desktopDefaults } from './desktop'
import { developerDefaults } from './developer'
import { graphicsDefaults } from './graphics'
import { shortcuts } from './keys'
import { defaults, miniDefaults, type Prefs, type State } from './model'

type Group<T> = { zh: string; en: string; keys: (keyof T)[] }
const keys = <T extends object>(values: T) => Object.keys(values) as (keyof T)[]
const group = (zh: string, en: string, ...keys: (keyof Prefs)[]) => ({ zh, en, keys })
const transitions = group('预读、衔接与混音提示', 'Preloading, transitions and cues', 'transition', 'preload', 'fade',
  'preloadSeconds', 'crossfadeSeconds', 'crossfadeCurve', 'adaptiveMix', 'mixRing', 'mixCard')
const models = group('分析与模型设置', 'Analysis and model settings', 'mixSuspend', 'mixThreads', 'mixBeatModel',
  'mixGpu', 'mixAdapter', 'mixKeyModel', 'mixVocalModel', 'mixMirror')
const mixing = keys(defaults).filter(key =>
  key.startsWith('mix') && !transitions.keys.includes(key) && !models.keys.includes(key)
)

// 归属按设置编辑器划分，包含被其他开关隐藏的控件。禁止按 DOM 推断或重置播放状态、文件及账号数据。
export const pageGroups = {
  appearance: [
    group('通知与提示', 'Notifications and hints', 'noticeDuration', 'tooltipDelay'),
    group('稍后再听浮签', 'Listen later handle', 'scratchHandle', 'scratchPosition'),
    group('歌曲信息卡','Track card','cardMode','cardSeconds','cardX','cardY','cardOnHome','cardInPlayer','cardInObs'),
    group('封面选歌','Cover browser','wallDensity','wallFollow','wallRemember','wallCard','wallBleed','wallSquare','wallMinSize','wallMinOpacity','wallShortcut','wallShortcutKey','wallAction','wallGesture'),
    group('墙体与信息缝','Wall and strip','wallSuite','wallRadioHide','wallLook','wallFinite','wallWindows','wallStack','wallWide','wallTilt','wallDirection','wallClear','wallStyle','wallLyrics','wallBlur','wallBadge','wallVignette','wallTint','wallColor','wallTintAmount'),
    group('播放栏布局与指针','Bar layout and cursor','barLayout','barLift','hideAudioProgress','hideAudioTools','persistentTransport','persistentBack','cursorMode','audioIdleMs'),
    group('界面与歌词字体', 'Interface and lyric fonts', 'uiFont', 'lyricFont'),
    group('窗口与列表', 'Window and lists', 'windowSize', 'rememberWindow', 'showSongPlays',
      'compact', 'shadow', 'corners', 'wheelStep'),
    group('进度条与播放按钮', 'Timeline and controls', 'showSongSections', 'showSectionSeek', 'showChorus', 'autoDetectChorus',
      'chorusAudio', 'preAnalyzeChorus', 'showSeekButtons', 'showSheetButton'),
    group('播放页封面', 'Now playing artwork', 'immersiveCover', 'coverBounce', 'coverTilt'),
    group('导航与栏目', 'Navigation and sections', 'showTabText', 'showMotto', 'annualTabEnabled',
      'recommendTabEnabled', 'rankTabEnabled', 'playlistTabEnabled', 'albumTabEnabled', 'artistTabEnabled',
      'radioTabEnabled', 'mvTabEnabled', 'userTabEnabled')
  ],
  lyrics: [
    group('歌词交互与预览', 'Lyric controls and preview', 'lyricCopyMode', 'lyricMouseSeek', 'lyricPreviewStart'),
    group('歌词视频导出预设', 'Lyric movie defaults', 'movieDefaultCodec', 'movieDefaultPortrait', 'movieDefaultSize', 'movieDefaultFps', 'movieDefaultPlacement'),
    group('歌词匹配与过滤','Lyric matching and filtering','lyricPreference','crossLyrics','excludedLyrics','preferredLyrics','keepWordLyrics','lyricKeywords','lyricPattern','hideLyricCredits','lyricRulesPaused'),
    group('Folia 动效', 'Folia effects', 'foliaRandom', 'foliaDisplay', 'foliaAutoHide', 'foliaBeatPulse', 'foliaAnalysis'),
    group('翻译与文字转换', 'Translation and script', 'translation', 'furigana', 'romaji', 'traditionalLyric', 'script'),
    group('普通歌词', 'Normal lyrics', 'lyricAlign', 'fontSize', 'lyricReadingFirst', 'lyricHideOriginal', 'follow', 'regularLook'),
    group('逐字与同步', 'Highlighting and timing', 'wordByWord', 'simulateLyrics', 'offset'),
    group('桌面歌词样式', 'Desktop lyric style', 'deskMode', 'deskAlign', 'deskBackground', 'deskSize', 'opacity',
      'deskShade', 'desktopIndependent', 'desktopText', 'desktopAccent'),
    group('桌面歌词行为', 'Desktop lyric behavior', 'deskSimulate', 'deskCountdownSeconds', 'deskToolbarResponse', 'deskCountdown', 'deskTitle', 'hideDeskVideo',
      'deskTop', 'lock', 'deskReturnMotion')
  ],
  themes: [
    group('歌曲主题','Song themes','songThemes','songThemeMode'),
    group('静音视频背景', 'Muted video background', 'videoBackdrop', 'backdropFit', 'backdropOpacity'),
    group('主题与配色', 'Theme and colors', 'theme', 'followOS', 'appearanceMode', 'coverAccent', 'blendCover',
      'readable', 'spectrumColor', 'foliaColor'),
    group('窗口、卡片与播放栏', 'Window, cards and player bar', 'material', 'playerMaterial', 'glassTint', 'cardMaterial', 'cardTint', 'barStyle', 'barGlass'),
    group('背景模糊与明暗', 'Background blur and shade', 'blur', 'shade')
  ],
  mini: [group('迷你窗口与播放条', 'Mini window and controls', ...keys(miniDefaults)),
    group('音乐岛交互', 'Island controls', 'islandWheelVolume', 'islandFocusHideMs')],
  desktop: [group('窗口、缩放与动态壁纸', 'Window, zoom and live wallpaper', 'close', ...keys(desktopDefaults)),
    group('隐藏系统媒体信息', 'Hide system metadata', 'privateControls')],
  graphics: [
    group('动效、渲染与显卡', 'Motion, rendering and GPU', 'reduce', 'reduceListMotion', 'powerSave', ...keys(graphicsDefaults))
  ],
  playback: [
    group('定时和练习预设', 'Timer and practice defaults', 'sleepDefaultMinutes', 'practiceDefaultBeats', 'practiceDefaultBpm'),
    group('步长与续播', 'Steps and resume', 'volumeStepPercent', 'longMediaMinutes', 'resumeRewindSeconds', 'previousBehavior', 'queueInitialTab'),
    group('点歌范围与视图','Track scope and view','filteredQueue','clickView'),
    transitions,
    group('自动混音', 'AutoMix', ...mixing),
    models,
    group('响度与淡入淡出', 'Loudness and fades', 'replay', 'smartGain', 'albumGain', 'smartTarget', 'smoothPause',
      'pauseFadeMs', 'resumeFadeMs', 'fadeStop', 'stopFadeMs', 'transcodeFallback', 'keepEffects'),
    group('队列与播放行为', 'Queue and playback behavior', 'queuePlacement', 'doubleClick', 'shuffleRoundNoRepeat',
      'autoResume', 'savePosition', 'rememberLongMedia', 'preventDisplaySleep', 'voiceInputPause', 'seekStep', 'remaining'),
    group('音质与画质', 'Audio and video quality', 'playQuality', 'preferLossless', 'mvQuality'),
    group('视频与字幕', 'Video and subtitles', 'videoMode', 'separateVideoVolume', 'videoFocus', 'videoOnly',
      'videoSeek', 'videoHideMs', 'resumeVideo', 'videoRemaining', 'videoSpeed', 'subtitleOffset', 'subtitleSize', 'highContrastCaptions'),
    group('视频画中画', 'Picture in picture', 'pipLock', 'pipSnap', 'rememberPip')
  ],
  output: [
    group('输出模式与设备', 'Output mode and devices', 'output', 'restoreOutput', 'pauseOnDisconnect', 'nativeDevice', 'device'),
    group('延迟与采样格式', 'Latency and format', 'resampleQuality', 'lowLatency', 'outputPriority', 'depth', 'autoRate', 'rate')
  ],
  local: [
    group('回顾与历史分组', 'Reports and history groups', 'historyRepeatMinutes', 'reportInitialPeriod', 'annualAutoAdvance'),
    group('扫描与排序', 'Scanning and sorting', 'newFolderAudioOnly', 'recursive', 'minimum', 'rememberSort', 'sort', 'desc'),
    group('信息补全与歌词', 'Metadata and lyrics', 'metadataIntervalMs', 'fillTitle', 'fillArtist', 'fillAlbum', 'fillCover', 'fillOrder',
      'onlineLyrics', 'localLyricsPriority'),
    group('播放历史与隐私', 'History and privacy', 'historyEnabled', 'historyReports', 'historyPrivate',
      'historyShowSkips', 'historySkip', 'historyLimit', 'historyDays')
  ],
  sources: [
    group('默认音源', 'Default source', 'defaultSource', 'rememberSources'),
    group('解析、换源与重试', 'Resolvers, fallback and retries', 'javaResolvers', 'autoSwitch', 'autoUpgrade',
      'downloadSwitch', 'downloadSwitchAudioOnly', 'skipFailed', 'failedSkipSeconds', 'skipLimit', 'connectionRetries')
  ],
  search: [
    group('综合搜索与推荐', 'Combined search and discovery', 'searchExcludedSources', 'searchAssistance', 'discoveryRepeat'),
    group('加载与评论', 'Loading and comments', 'autoLoadNetworkPages', 'commentInitialOrder'),
    group('热搜、建议与搜索记录', 'Trending, suggestions and history', 'hotSearch', 'hotSearchColumns', 'suggest', 'pauseSearchHistoryInPrivate', 'pauseSuggestionsInPrivate', 'suggestionDelayMs', 'searchLimit'),
    group('结果显示与加载', 'Results and loading', 'highlightSearchResults', 'pageSize', 'commentPageSize')
  ],
  downloads: [
    group('任务与下载策略', 'Tasks and download policy', 'concurrency', 'downloadLimit', 'downloadReserve',
      'embedDownloadCover', 'downloadPreview', 'downloadCompact', 'downloadAfter', 'duplicate'),
    group('命名与质量', 'Naming and quality', 'customTemplate', 'downloadPattern', 'downloadQuality', 'mvDownloadQuality'),
    group('歌词文件', 'Lyric files', 'downloadLyrics', 'embedLyrics', 'downloadLyricTracks', 'verbatimTimeline', 'lyricLrcCopy')
  ],
  general: [
    group('家庭遥控刷新', 'Home remote refresh', 'homeRefreshSeconds'),
    group('分区教程','Contextual help','tipsMode','tipsTouch'),
    group('启动时进入播放页','Start in player','startupPlayer'),
    group('启动与音量', 'Startup and volume', 'startup', 'rememberLibraryPage', 'fixedPage', 'fixedSource',
      'fixedSection', 'volumeMode', 'fixedVolume'),
    group('浏览记忆与隐私', 'Browsing and privacy', 'browseRetentionDays', 'rememberTabs', 'rememberFilters', 'rememberScroll',
      'rememberDetails', 'rememberSettings', 'rememberCommandGroup', 'rememberSearchText', 'rememberFilterText', 'privateBrowsing'),
    group('语言与自动更新', 'Language and automatic updates', 'language', 'languageSystem', 'autoCheckUpdates', 'autoDownloadUpdates')
  ],
  shortcuts: [
    group('命令使用记录', 'Command usage', 'commandUsage'),
    group('快捷键与队列行为', 'Shortcut and queue behavior', 'shortcutsOn', 'queueKeepOpen'),
    group('自定义按键', 'Custom bindings', ...keys(shortcuts), 'commandKeys')
  ],
  network: [
    group('超时与缓冲', 'Timeout and buffering', 'mediaTimeout', 'bufferMiB', 'bufferSeconds'),
    group('代理服务器', 'Proxy server', 'proxy')
  ],
  storage: [
    group('歌词内存缓存','Lyric memory cache','lyricMemory'),
    group('缓存策略与容量', 'Cache policy and limits', 'cachePolicy', 'cacheLimit', 'memoryReplay', 'diskCache', 'streamCacheLimit')
  ],
  about: [group('更新通道与提醒', 'Update channel and reminder', 'updateChannel', 'updateReminder')],
  developer: [group('日志与内存监测', 'Logging and memory monitoring', ...keys(developerDefaults))]
}
export type PreferencePage = keyof typeof pageGroups
export const preferencePages = keys(pageGroups) as [PreferencePage, ...PreferencePage[]]

const integrations: Group<ConnectionOptions>[] = [
  { zh: '直播叠加层', en: 'OBS overlay', keys: ['obs', 'obsPort', 'transparent', 'showSong', 'hidePaused',
    'keepMotion', 'layout', 'alignment', 'secondary', 'size', 'color', 'obsPalette', 'obsAccent', 'obsBackground', 'delay'] },
  { zh: '歌词服务与舞台', en: 'Lyric service and stage', keys: ['lyrics', 'lyricsPort', 'translations', 'words',
    'stage', 'stagePort', 'stagePlayerRead', 'source', 'capPort', 'nowPort', 'player', 'basis', 'sticky'] },
  { zh: 'Discord 动态', en: 'Discord presence', keys: ['discord', 'appId', 'shareArtist', 'shareAlbum', 'sharePaused', 'shareCover', 'showTime'] }
]

function changes<T extends object>(groups: Group<T>[], current: T, original: T) {
  const patch: Partial<T> = {}
  const items: { zh: string; en: string; count: number; fields: string[] }[] = []
  for (const { zh, en, keys } of groups) {
    const fields: string[] = []
    for (const key of keys) {
      const value = original[key]
      if (value === current[key]) continue
      if (typeof value === 'object' && JSON.stringify(value) === JSON.stringify(current[key])) continue
      patch[key] = typeof value === 'object' ? structuredClone(value) : value
      fields.push(String(key))
    }
    if (fields.length) items.push({ zh, en, count: fields.length, fields })
  }
  return { patch, items }
}

export function pageReset(page: PreferencePage, { prefs, scenes }: Pick<State, 'prefs' | 'scenes'>) {
  const plan = changes(pageGroups[page], prefs, defaults)
  const count = page === 'themes' ? Object.keys(scenes).length : 0
  if (count) plan.items.push({ zh: '各页面独立背景', en: 'Per-page backgrounds', count, fields: [] })
  return plan
}

export function connectionReset(config: ConnectionOptions) {
  return changes(integrations, config, connectionDefaults)
}
