import { miniEdges } from './mini'
import { sorts } from './lists'
import { endpointId, sampleRates } from '../shared/output'
import { allowedKey, type Binding } from '../shared/keys'
import type { Prefs } from '../shared/model'
import catalog from '../shared/catalog.json'
import { windowPresets } from './layout'
import { fonts } from '../shared/fonts'
import { channels, sourceChoice } from '../shared/sources'
type RecordData = Record<string, unknown>
const record = (raw: unknown): RecordData =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as RecordData) : {}
const indexed = (values: string[], key: unknown) =>
  typeof key === 'number' && Number.isInteger(key) ? values[key] : undefined
const sourceIds = [...Object.keys(channels), 'ALL']
const align = ['left', 'center', 'right']
const actions: Record<string, Binding> = {
  playOrPause: 'keyToggle',
  playLast: 'keyPrev',
  playNext: 'keyNext',
  backward: 'keyRewind',
  forward: 'keyForward',
  videoFullScreen: 'keyFull',
  volumeDown: 'keyDown',
  volumeUp: 'keyUp',
  mute: 'keyMute',
  desktopLyrics: 'keyDesktop',
  miniPlayer: 'keyMini',
  mainWindow: 'keyHome'
}
export function javaChord(raw: unknown) {
  if (
    !Array.isArray(raw) ||
    raw.length > 5 ||
    !raw.every(Number.isInteger) ||
    new Set(raw).size !== raw.length
  )
    return
  const parts = raw.filter((x) => ![17, 157, 18, 16].includes(x))
  if (parts.length !== 1) return
  const code = parts[0]
  const key =
    code >= 112 && code <= 123
      ? 'F' + (code - 111)
      : (code >= 65 && code <= 90) || (code >= 48 && code <= 57)
        ? String.fromCharCode(code)
        : ['PageUp', 'PageDown', 'End', 'Home', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'][
            code - 33
          ]
  if (!key) return
  const s = [
    raw.includes(17) && 'Ctrl',
    raw.includes(157) && 'Meta',
    raw.includes(18) && 'Alt',
    raw.includes(16) && 'Shift',
    key
  ]
    .filter(Boolean)
    .join('+')
  if (allowedKey(s)) return s
}
export const sections = [
  'playlist',
  'artist',
  'album',
  'radio',
  'user',
  'mv',
  'lyricSearch',
  'programSearch'
]
export function styleIds(value: unknown) {
  const ids = typeof value === 'string' ? value.split(',') : Array.isArray(value) ? value : []
  return [...new Set(ids.filter((id): id is string => catalog.styles.some((s) => s.id === id)))]
}
export function readBehavior(raw: RecordData, prefs: Partial<Prefs>) {
  const behavior = record(raw.behavior),
    desk = record(raw.desktopLyricView),
    play = record(raw.playbackPreferences),
    audio = record(raw.audioOutput),
    net = record(raw.mediaNetwork)
  function put(data: RecordData, keys: Partial<Record<keyof Prefs, string>>, type: string) {
    for (const [dest, k] of Object.entries(keys))
      if (typeof data[k] === type) Reflect.set(prefs, dest, data[k])
  }
  function choice(k: keyof Prefs, values: string[], index: unknown) {
    const value = indexed(values, index)
    if (value !== undefined) Reflect.set(prefs, k, value)
  }
  put(
    raw,
    {
      autoCheckUpdates: 'autoUpdate',
      showSeekButtons: 'showFobButton',
      showSheetButton: 'showSheetButton',
      compact: 'compactLists',
      showTabText: 'showTabText',
      reduceListMotion: 'reduceListMotion',
      shortcutsOn: 'keyEnabled',
      coverBounce: 'albumCoverJellyEnabled',
      coverTilt: 'albumCoverTiltEnabled',
      videoFocus: 'videoOnly'
    },
    'boolean'
  )
  for (const key of [
    'recommendTabEnabled',
    'rankTabEnabled',
    'playlistTabEnabled',
    'albumTabEnabled',
    'artistTabEnabled',
    'radioTabEnabled',
    'mvTabEnabled',
    'userTabEnabled',
    'spectrumGradient'
  ] as const) {
    if (typeof raw[key] === 'boolean') prefs[key] = raw[key]
  }
  choice('spectrumResponse', ['smooth', 'balanced', 'fast'], raw.spectrumResponse)
  const range = indexed(['6000', '10000', '16000'], raw.spectrumRange)
  const spacing = indexed(['9', '6', '4.5'], raw.spectrumDensity)
  if (range) prefs.spectrumMax = Number(range)
  if (spacing) prefs.spectrumStep = Number(spacing)
  put(raw, { videoSeek: 'videoFobTime', cacheLimit: 'maxCacheSize' }, 'number')
  if (typeof raw.videoTimeElapsedMode === 'boolean') prefs.videoRemaining = !raw.videoTimeElapsedMode
  const theme = record(raw.themeSettings)
  put(behavior, { glassTint: 'glassTint' }, 'number')
  put(theme, { barGlass: 'glass' }, 'number')
  put(theme, { readable: 'readable', desktopIndependent: 'desktopIndependent' }, 'boolean')
  put(theme, { desktopText: 'desktopText', desktopAccent: 'desktopAccent' }, 'string')
  choice('spectrumColor', ['theme', 'cover', 'gradient', 'mono'], theme.spectrum)
  choice('foliaColor', ['original', 'theme', 'cover'], theme.folia)
  if (typeof theme.mode === 'string' && ['SYSTEM', 'THEME', 'AUTO', 'LIGHT', 'DARK'].includes(theme.mode)) {
    prefs.followOS = theme.mode === 'SYSTEM'
    prefs.appearanceMode = prefs.followOS ? 'theme' : theme.mode.toLowerCase()
  }
  if (theme.source === 0 || theme.source === 1 || theme.source === 2) {
    prefs.coverAccent = theme.source !== 0
    prefs.blendCover = theme.source === 2
  }
  if (typeof theme.reduceMotion === 'boolean') prefs.reduce = theme.reduceMotion
  if (typeof raw.systemGlass === 'boolean') prefs.material = raw.systemGlass ? 'acrylic' : 'none'
  choice('miniEdge', [...miniEdges], raw.miniEdge)
  put(raw, { miniWidth: 'miniWidth', miniPosition: 'miniPosition' }, 'number')
  choice(
    'uiFont',
    fonts.map((font) => font.key),
    raw.uiFont
  )
  choice('windowSize', windowPresets, raw.windowSize)
  choice('close', ['ask', 'hide', 'exit'], raw.closeWindowOption)
  choice(
    'theme',
    catalog.themes.map((t) => t.id),
    raw.currentThemeIndex
  )
  choice('language', ['zh', 'en'], raw.uiLanguage)
  choice('lyricAlign', align, raw.lyricAlignment)
  const subtitle = indexed(['translation', 'roman', 'traditional'], raw.lyricType)
  if (subtitle) {
    prefs.translation = subtitle === 'translation'
    prefs.romaji = subtitle === 'roman'
    prefs.traditionalLyric = subtitle === 'traditional'
  }
  if (typeof raw.verbatimTimeline === 'boolean') prefs.verbatimTimeline = raw.verbatimTimeline
  if (raw.verbatimTimeline === false) prefs.lyricLrcCopy = true
  choice('deskAlign', align, desk.alignment)
  choice('deskMode', ['single', 'dual', 'next'], desk.layout)
  choice('deskBackground', ['clear', 'soft', 'contrast'], desk.background)
  put(
    desk,
    {
      deskCountdown: 'countdown',
      deskSimulate: 'simulate',
      deskTitle: 'keepTitle',
      hideDeskVideo: 'hideForVideo'
    },
    'boolean'
  )
  if (desk.background === 1 || desk.background === 2)
    prefs.deskShade = typeof desk.backingOpacity === 'number' ? desk.backingOpacity : 65
  if (desk.background === 0) prefs.deskShade = 0
  for (const [name, action] of Object.entries(actions)) {
    const chord = javaChord(raw[name + 'Keys'])
    if (chord) prefs[action] = chord
  }
  put(
    behavior,
    {
      rememberWindow: 'rememberWindow',
      rememberSort: 'rememberSort',
      shadow: 'shadow',
      recursive: 'recursive',
      skipFailed: 'skipFailed',
      suggest: 'suggestions',
      hotSearch: 'hotSearch',
      rememberSources: 'rememberSources',
      separateVideoVolume: 'separateVideoVolume'
    },
    'boolean'
  )
  put(
    behavior,
    {
      skipLimit: 'skipLimit',
      minimum: 'minimumSeconds',
      videoHideMs: 'videoHideMs',
      follow: 'followSeconds',
      wheelStep: 'wheelStep'
    },
    'number'
  )
  const sort = sorts.find(([, code]) => code === behavior.sortMethod)
  if (sort) prefs.sort = sort[0]
  if (raw.sortOrder === 0 || raw.sortOrder === 1) prefs.desc = raw.sortOrder === 1
  choice('cachePolicy', ['overflow', 'trim', 'manual'], behavior.cleanup)
  choice('startup', ['main', 'mini', 'tray'], behavior.startup)
  choice('volumeMode', ['last', 'fixed', 'muted'], behavior.volumeMode)
  const defaultSource = sourceChoice(indexed(sourceIds, behavior.defaultSource))
  if (defaultSource) prefs.defaultSource = defaultSource
  choice('doubleClick', ['source', 'replace', 'next', 'append'], behavior.doubleClick)
  choice('duplicate', ['rename', 'skip', 'ask'], behavior.conflict)
  choice('corners', ['small', 'normal', 'large'], behavior.corners)
  if (typeof behavior.videoVolume === 'number' && behavior.videoVolume >= 0)
    prefs.videoVolume = behavior.videoVolume / 100
  if (typeof behavior.fixedVolume === 'number') prefs.fixedVolume = behavior.fixedVolume / 100
  if (
    typeof behavior.downloadTemplate === 'string' &&
    behavior.downloadTemplate.includes('{title}') &&
    !/[\\/]/.test(behavior.downloadTemplate)
  )
    prefs.downloadPattern = behavior.downloadTemplate
  if (
    typeof behavior.customTemplate === 'string' &&
    behavior.customTemplate.includes('{title}') &&
    behavior.customTemplate.length <= 100 &&
    !/[\\/]/.test(behavior.customTemplate)
  )
    prefs.customTemplate = behavior.customTemplate
  put(
    play,
    {
      savePosition: 'rememberPosition',
      preload: 'preload',
      autoResume: 'autoResume',
      smoothPause: 'smoothPause',
      fadeStop: 'fadeStop',
      keepEffects: 'keepEffects'
    },
    'boolean'
  )
  if (typeof play.transition === 'string' && ['NORMAL', 'GAPLESS', 'CROSSFADE'].includes(play.transition))
    prefs.transition = play.transition.toLowerCase()
  put(play, { crossfadeSeconds: 'fadeSeconds' }, 'number')
  put(behavior, { pageSize: 'pageSize', commentPageSize: 'comments' }, 'number')
  put(
    net,
    {
      connectionRetries: 'retries',
      mediaTimeout: 'timeout',
      bufferMiB: 'bufferMiB',
      bufferSeconds: 'bufferSeconds'
    },
    'number'
  )
  put(net, { diskCache: 'diskCache' }, 'boolean')
  if (typeof net.preferLossless === 'boolean') prefs.preferLossless = net.preferLossless
  if (audio.mode === 'WASAPI' || audio.mode === 'EXCLUSIVE' || audio.mode === 'AUTO')
    prefs.output = audio.mode === 'AUTO' ? 'browser' : audio.mode === 'WASAPI' ? 'shared' : 'exclusive'
  put(audio, { resampleQuality: 'quality' }, 'number')
  put(audio, { lowLatency: 'lowLatency' }, 'boolean')
  if (endpointId(audio.device)) prefs.nativeDevice = audio.device
  if (typeof audio.rate === 'number') {
    prefs.autoRate = audio.rate === 0
    if (sampleRates.includes(audio.rate)) prefs.rate = audio.rate
    else prefs.autoRate = true
  }
  if ([16, 24, 32].includes(Number(audio.bits))) prefs.depth = 'S' + audio.bits + 'LE'
  if (audio.bits === 0) prefs.depth = 'auto'
  if (audio.bypass === true) prefs.effectsOn = false
  const sourceMemory: Record<string, string> = {},
    catalogSearches: Record<string, string[]> = {}
  for (const kind of ['music', ...sections]) {
    const key = sourceChoice(indexed(sourceIds, behavior['source.' + kind.toUpperCase()]))
    if (key) sourceMemory[kind] = key
    const history = raw[kind + 'HistorySearch']
    if (kind !== 'music' && Array.isArray(history))
      catalogSearches[kind] = history
        .filter((v): v is string => typeof v === 'string' && !!v.trim() && v.length <= 200)
        .slice(0, 100)
  }
  return {
    catalogSearches,
    sourceMemory,
    styleStars: styleIds(raw.lyricStyleFavorites),
    styleRecent: styleIds(raw.recentLyricStyles).slice(0, 4),
    desktop: typeof raw.showDesktopLyric === 'boolean' ? raw.showDesktopLyric : undefined,
    desktopWidth:
      typeof desk.width === 'number' &&
      Number.isInteger(desk.width) &&
      desk.width >= 320 &&
      desk.width <= 32768
        ? desk.width
        : 900
  }
}
export function startPreferences(p: Prefs) {
  if (p.volumeMode === 'fixed') {
    p.volume = p.fixedVolume
    p.mute = false
  } else if (p.volumeMode === 'muted') p.mute = true
  if (!p.rememberSort) {
    p.sort = ''
    p.desc = false
  }
}
