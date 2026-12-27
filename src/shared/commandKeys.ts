import { spectrumTypes } from '../core/spectrum'
import { sorts } from '../core/lists'
import catalog from './catalog.json'
import { scenes } from './listening'
import { eqPresets } from './eqPresets'
import { allowedKey, bindings, type Binding, shortcuts } from './keys'

export const settingsDestinations = [
  'appearance',
  'lyrics',
  'themes',
  'mini',
  'desktop',
  'graphics',
  'playback',
  'output',
  'local',
  'sources',
  'search',
  'downloads',
  'general',
  'shortcuts',
  'network',
  'connections',
  'storage',
  'about',
  'engine',
  'developer'
] as const

export const visualizerCommand = (id: string) => 'visualizer-' + id.replaceAll(':', '-')
export const themeCommand = (id: string) => 'theme-' + id

// IDs are stable across language, current media, settings pages and restarts.
// Only these names can come back from a saved shortcut or global accelerator.
export const commandGroups = {
  panel: 'palette execute help settingsFind',
  playback:
    'toggle play pause previous next stop rewind forward seek volume volumeUp volumeDown mute speed pitch loop endAfterTrack repeatOne sequence repeat shuffle sleep cancelTimer playbackTools mark loopStart loopEnd clearLoop repeatLine chapterEnd restart sleepOptions endOfTrack chapters chapterPrevious chapterNext chapterLoop importChapters bookmarks bookmarkPrevious bookmarkNext normalTransition gapless crossfade autoMix fadeStop mixRing mixCard videoStop videoRepeat videoNext resumeVideo videoFit videoStats pip videoFocus videoOnly closeVideo',
  queue:
    'find queuePanel queuePage locate saveQueue shuffleQueue dedupe reverse undo redoQueue clearUpcoming clearQueue queueNext queueEnd queueRemove queueKeepOpen',
  track:
    'jot unjot note like info addToPlaylist comments sheets linkedMv downloadMv download downloadLyric sourceChoice sourcePage reveal saveCover reloadTags currentArtist currentAlbum quality quality-standard quality-high quality-super quality-lossless quality-hires quality-atmosphere quality-master',
  library: [
    'sort-default sortDirection sortAscending sortDescending saveSort removeSelected playVisible enqueueVisible insertVisible',
    ...sorts.map(([id]) => 'sort-' + id),
    'scratchpad jotSelected playLater openPlaylist playPlaylist enqueuePlaylist insertPlaylist search searchLyrics searchArtist searchAlbum searchPlaylist searchRadio searchProgram searchMv searchUser localSearch filter listAll listInvert listClear playSelected appendSelected insertSelected likeSelected local liked history downloads discover charts playlists albums artists radios mvTop annual create files folder checkFiles homeLibrary podcast'
  ].join(' '),
  lyrics:
    'localLyricsFirst onlineLyricsFirst lyrics style styleDraw stylePool styleTempo samplingRestart samplingReport openLyrics lyricFile lyricMatch exportLrc exportSrt exportVtt exportAss offset translation romaji furigana traditionalLyric wordByWord simulateLyrics onlineLyrics lyricLarger lyricSmaller lyricReset deskLarger deskSmaller deskDual deskCountdown deskTitle loadCaption loadSecondary embeddedCaptions nextCaption nextSecondary captionsOff captionEarlier captionLater captionReset highContrastCaptions',
  sound: [
    'outputSystem outputShared outputExclusive exclusiveToggle spectrumPeak spectrumGradient spectrumSmooth spectrumBalanced spectrumFast',
    ...spectrumTypes.map((type) => 'spectrum-' + type),
    'effects spectrum effectsOn spectrumOn adaptiveMix preload smoothPause autoSwitch autoUpgrade preferLossless skipFailed shuffleRoundNoRepeat separateVideoVolume voiceInputPause preventDisplaySleep keepEffects mono limiter compress replaygainOff replaygainTrack replaygainAlbum replaygainAuto presets signalPath restoreOutput pauseOnDisconnect',
    ...scenes.map((x) => 'sound-' + x.id),
    ...eqPresets.map((x) => 'eq-' + x.id.replaceAll('_', '-'))
  ].join(' '),
  window: [
    'visualizer visualizerPrevious visualizerNext colorTheme themePrevious themeNext',
    ...catalog.styles.map(({ id }) => visualizerCommand(id)),
    ...catalog.themes.map(({ id }) => themeCommand(id)),
    'player home fullscreen main mini miniUnlock desktop island findIsland minimize maximize zoomIn zoomOut zoomReset immersiveCover appearance theme reduce compact powerSave remaining miniTop deskTop desktopLock desktopRecenter coverBounce coverTilt coverAccent blendCover showSeekButtons showSongSections showChorus showSheetButton followSystem lightMode darkMode'
  ].join(' '),
  tools:
    'downloadFolder videoFolder retryJobs pauseDownloads resumeDownloads playDownloads verifyDownloads undoDownloadRemoval openCacheFolder themeFolder importTheme exportTheme backup updates',
  settings: ['settings', 'musicAccounts', 'donate', ...settingsDestinations.map((id) => 'settings-' + id)].join(' ')
}
export type CommandGroup = keyof typeof commandGroups
export const groups = Object.keys(commandGroups) as CommandGroup[]
export const commandIds = groups.flatMap((group) => commandGroups[group].split(' '))
const known = new Set(commandIds)
export const legacyCommands: Record<Binding, string> = {
  keyToggle: 'toggle',
  keyPrev: 'previous',
  keyNext: 'next',
  keyRewind: 'rewind',
  keyForward: 'forward',
  keyFull: 'fullscreen',
  keyUp: 'volumeUp',
  keyDown: 'volumeDown',
  keyMute: 'mute',
  keyDesktop: 'desktop',
  keyMini: 'mini',
  keyHome: 'main'
}
export const legacyBinding = (id: string) => bindings.find((k) => legacyCommands[k] === id)
export const executeCodes: Record<string, string> = {
  n: 'next',
  b: 'previous',
  l: 'loop',
  r: 'shuffleQueue',
  q: 'find',
  f: 'search',
  h: 'help',
  o: 'settings',
  t: 'theme',
  d: 'appearance',
  k: 'mark',
  m: 'spectrum',
  g: 'settings-appearance',
  v: 'volume',
  c: 'player',
  e: 'effects',
  a: 'lyricMatch',
  s: 'like',
  w: 'fullscreen',
  p: 'toggle',
  j: 'queuePanel',
  y: 'lyrics',
  u: 'jot',
  i: 'note',
  z: 'visualizer'
}

export type CommandKeys = Record<string, { key: string; global?: boolean }>
type PreferenceKeys = Record<Binding, string> & { commandKeys: CommandKeys }
export const defaultPaletteKey = (mac: boolean) => (mac ? 'Meta+K' : 'Ctrl+K')
export const displayChord = (key: string) => key.replace('Meta+', '⌘').replaceAll('Arrow', '')
export function commandKey(p: PreferenceKeys, id: string, mac: boolean) {
  const legacy = legacyBinding(id)
  if (legacy) return p[legacy]
  if (Object.hasOwn(p.commandKeys, id)) return p.commandKeys[id].key
  if (id !== 'palette') return ''
  const fallback = defaultPaletteKey(mac)
  // A pre-palette profile may already own Ctrl+K.
  return bindings.some((k) => p[k] === fallback) ||
    Object.values(p.commandKeys).some((item) => item.key === fallback)
    ? ''
    : fallback
}
export function commandForKey(p: PreferenceKeys, key: string, mac: boolean) {
  if (!key) return
  const legacy = bindings.find((k) => p[k] === key)
  if (legacy) return legacyCommands[legacy]
  if (commandKey(p, 'palette', mac) === key) return 'palette'
  return Object.keys(p.commandKeys).find((id) => p.commandKeys[id].key === key)
}
// A background binding must not take common editing commands away from other apps.
export function globalAllowed(key: string) {
  if (key === 'Alt+Space') return false
  return (
    /^(?:Ctrl|Alt|Meta)\+/.test(key) &&
    validCommandKey(key) &&
    !/^(Ctrl|Meta)\+(Shift\+)?(C|X|V|Z|Y|Insert)$/.test(key)
  )
}
export function acceleratorFor(key: string, platform: string) {
  return key.replace('Meta+', platform === 'darwin' ? 'Command+' : 'Super+').replace('Arrow', '')
}
export function validCommandKey(key: string) {
  return (
    allowedKey(key) &&
    ![
      'Shift+F10',
      'Ctrl+I',
      'Meta+I',
      'Meta+M',
      'Meta+H',
      'Ctrl+Shift+W',
      'Meta+Shift+W',
      'Alt+ArrowLeft',
      'Ctrl+0',
      'Meta+0',
      'Meta+W',
      'Meta+Q',
      'Meta+A',
      'Meta+F',
      'Meta+R',
      'Alt+Shift+D',
      'Alt+Shift+M'
    ].includes(key)
  )
}

// On profile import, retire only obsolete bindings. A newly reserved shortcut
// must not cause unrelated valid commands to revert to their defaults.
export function migrateShortcutPrefs(data: object) {
  const next = { ...data } as Record<string, unknown>
  for (const name of bindings) {
    const key = next[name]
    if (typeof key === 'string' && !validCommandKey(key)) next[name] = ''
  }
  const raw = next.commandKeys
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const kept: CommandKeys = {}
    for (const [id, item] of Object.entries(raw)) {
      if (!known.has(id) || !item || typeof item.key !== 'string') continue
      const key = validCommandKey(item.key) ? item.key : ''
      if (item.global === true && globalAllowed(key)) kept[id] = { key, global: true }
      else if (!legacyBinding(id)) kept[id] = { key }
    }
    next.commandKeys = kept
  }
  return next
}

// Validate the entire patch before changing either side of a shared binding.
// An empty key means explicitly unbound, absence means use the platform default.
export function applyCommandKeys(p: PreferenceKeys, data: object) {
  if (!Object.hasOwn(data, 'commandKeys') && !bindings.some((k) => Object.hasOwn(data, k))) return
  const next = { ...shortcuts }
  const used = new Set<string>()
  for (const k of bindings) {
    const key = Object.hasOwn(data, k) ? Reflect.get(data, k) : p[k]
    if (typeof key !== 'string' || (key && (!validCommandKey(key) || used.has(key)))) return false
    next[k] = key
    if (key) used.add(key)
  }
  const raw = Object.hasOwn(data, 'commandKeys') ? Reflect.get(data, 'commandKeys') : p.commandKeys
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length > known.size)
    return false
  const result: CommandKeys = {}
  for (const [id, value] of Object.entries(raw)) {
    if (!known.has(id) || !value || typeof value !== 'object' || !('key' in value)) return false
    const key = value.key
    const legacy = legacyBinding(id)
    const global = 'global' in value ? value.global : false
    if (typeof key !== 'string' || typeof global !== 'boolean' || (global && !globalAllowed(key)))
      return false
    if (legacy) {
      if (!global || next[legacy] !== key) continue
    } else if (key) {
      if (!validCommandKey(key) || used.has(key)) return false
      used.add(key)
    }
    result[id] = global ? { key, global: true } : { key }
  }
  Object.assign(p, next, { commandKeys: result })
  return true
}
