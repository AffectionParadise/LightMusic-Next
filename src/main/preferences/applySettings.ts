import { windowEffects } from '../windows/preferenceEffects'
import type { PlaybackSession } from '../playback/session'
import type { PlayerWindows } from '../windows/playerWindows'
import { effectProfile, tunePatch } from '../../shared/effectProfiles'
import { noteSearchPrivacy } from '../../core/browseMemory'
import { privateMode } from '../../shared/playHistory'
import type { LocalLibrary } from '../library/localLibrary'
import { matchFields } from '../../shared/localLibrary'
import { preferredAudio } from '../../shared/quality'
import { app } from 'electron'
import { restoreFoliaConnection } from '../integrations/foliaCommands'
import { active, type Command, type State } from '../../shared/model'
import { miniWheelVolume } from '../../core/mini'
import { stepVolume } from '../../core/volume'
import { interfaceLanguage } from '../../shared/windowOptions'
import { displayLyrics } from '../work'
import { outputPreference } from '../../shared/output'
import type { Output } from '../../services/media/wasapi'
import { streamLimit } from '../../shared/storage'
import { proxy, trimCache } from '../system'
import { zoomPatch } from '../../shared/desktop'
import type { Library } from '../library/library'
import { update } from './preferences'
import type { AudioCache } from '../playback/mediaBuffer'
import { SettingsSession, type SettingsChange } from './settingsSession'
import type { Downloads } from '../downloads/downloads'
import catalog from '../../shared/catalog.json'
import type { StyleDirector } from '../playback/styleDirector'
import type { createCatalogueQueries } from '../library/catalogueQueries'
import { confirmHistoryPolicy } from './historyCommands'

export function systemLanguage(s: State) {
  if (s.prefs.languageSystem) s.prefs.language = interfaceLanguage(app.getPreferredSystemLanguages())
}
export function applyTheme(s: State, id: string) {
  if (![...catalog.themes, ...s.themes].some((x) => x.id === id) || s.themeArchive.includes(id))
    id = 'default'
  s.prefs.theme = id
  s.themeRecent = [id, ...s.themeRecent.filter((i) => i !== id)].slice(0, 10)
}
export function createSettingsHandler({
  lib,
  refresh,
  styleDirector,
  audioCache,
  cache,
  queries,
  scheduleUpdateReminder,
  localLibrary,
  downloads,
  sink,
  player,
  playback,
  finishCommand
}: {
  lib: Library
  refresh: () => void
  styleDirector: StyleDirector
  audioCache: AudioCache
  cache: string
  queries: ReturnType<typeof createCatalogueQueries>
  scheduleUpdateReminder: () => void
  localLibrary: LocalLibrary
  downloads: Downloads
  sink: Output
  player: Pick<PlayerWindows, 'applySettings'>
  playback: Pick<PlaybackSession, 'settings' | 'songLyrics'>
  finishCommand: () => string
}) {
  const s = lib.s
  const { memoryRecords } = queries
  const settingsSession = new SettingsSession()
  return async function settings(c: Command): Promise<string> {
    // 即使 React 尚未绘制完毕，快捷键对缩放和音量的增减也要基于上一步的最新值计算。
    if (c.type === 'uiZoom') c = { type: 'settings', patch: zoomPatch(s.prefs, c.direction) }
    if (c.type === 'volumeStep') {
      const p = s.prefs
      const key = active(s)?.video && p.separateVideoVolume ? 'videoVolume' : 'volume'
      const level = c.miniWheel
        ? miniWheelVolume(p[key], -c.direction, p.miniVolumeStep)
        : stepVolume(p[key], c.direction * p.volumeStepPercent)
      if (level === undefined) return ''
      c = { type: 'settings', patch: { [key]: level, mute: false } }
    }
    let change: SettingsChange | undefined
    if (c.type === 'resetSettingsPage' || c.type === 'settingsSession') {
      const result = settingsSession.prepare(c, s)
      if (typeof result === 'string') return result
      change = result
      c = { type: 'settings', patch: change.patch }
    }
    if (c.type === 'effectProfile') {
      let raw: unknown
      try {
        raw = JSON.parse(c.payload)
      } catch {
        return 'Invalid effect settings'
      }
      const profile = effectProfile(c.mode, raw, 'write')
      if (!profile) return 'Invalid effect settings'
      if (c.mode === 'tune') {
        Object.assign(s.prefs, tunePatch(profile))
        if (c.keywords !== undefined) s.prefs.tuneKeywords = c.keywords
      }
      const profiles = { ...s.prefs.foliaProfiles }
      if (Object.keys(profile).length) profiles[c.mode] = profile
      else delete profiles[c.mode]
      s.prefs.foliaProfiles = profiles
      refresh()
      return ''
    }
    if (c.type !== 'settings') return '操作不可用'
    const consent = confirmHistoryPolicy(lib, c.patch)
    if (consent && !(await consent)) {
      refresh()
      return change?.restore ? 'Revert cancelled' : ''
    }
    if (change && !change.current()) return 'Settings session expired'
    const audioQuality = preferredAudio(s.prefs)
    const autoUpgrade = s.prefs.autoUpgrade
    const quality = s.prefs.mvQuality
    const previousProxy = s.prefs.proxy,
      oldStyle = s.prefs.style
    const routing = () =>
      [
        s.prefs.output,
        s.prefs.autoRate ? 0 : s.prefs.rate,
        s.prefs.depth,
        s.prefs.nativeDevice,
        s.prefs.resampleQuality,
        s.prefs.lowLatency
      ].join('/')
    const oldPreference = outputPreference(s.prefs)
    const oldOutput = routing()
    const changedWindows = windowEffects(s.prefs, c.patch)
    const { diskCache, memoryReplay } = s.prefs
    const prior = { enabled: s.prefs.foliaRandom, style: oldStyle, config: s.prefs.foliaDisplay.director }
    update(s.prefs, c.patch)
    if ('historyPrivate' in c.patch || 'pauseSearchHistoryInPrivate' in c.patch) noteSearchPrivacy(s)
    if (
      'style' in c.patch ||
      'foliaRandom' in c.patch ||
      'foliaDisplay' in c.patch ||
      'historyPrivate' in c.patch
    )
      styleDirector.changed(
        s.prefs,
        lib.data[active(s)?.id ?? ''],
        s.session,
        privateMode(s) || !!s.privateTrack,
        prior,
        'style' in c.patch
      )
    if (Object.keys(c.patch).some((key) => key.startsWith('foliaAi'))) restoreFoliaConnection(s.prefs)
    if ('language' in c.patch || 'languageSystem' in c.patch) systemLanguage(s)
    if (
      ('lyricMemory' in c.patch || 'historyPrivate' in c.patch) &&
      (!s.prefs.lyricMemory || privateMode(s))
    )
      memoryRecords.clear('lyrics')
    if ('updateReminder' in c.patch || 'autoCheckUpdates' in c.patch || 'updateChannel' in c.patch)
      scheduleUpdateReminder()
    if ('rememberSort' in c.patch && !s.prefs.rememberSort) {
      s.prefs.sort = ''
      s.prefs.desc = false
    }
    if ('rememberSources' in c.patch && !s.prefs.rememberSources) s.sourceMemory = {}
    if (!s.prefs.rememberLibraryPage) delete s.navigation
    if (s.navigation && !s.prefs.rememberTabs) {
      delete s.navigation.section
      s.navigation.favorite = 'song'
    }
    const qualityChanged = audioQuality !== preferredAudio(s.prefs)
    if (qualityChanged) audioCache.forgetDowngrades()
    if (diskCache && !s.prefs.diskCache) audioCache.clear()
    else if (memoryReplay !== s.prefs.memoryReplay || diskCache !== s.prefs.diskCache)
      audioCache.clearMemory()
    if ('streamCacheLimit' in c.patch || 'cacheLimit' in c.patch) audioCache.setLimit(streamLimit(s.prefs))
    if ('cacheLimit' in c.patch || 'cachePolicy' in c.patch) {
      if (s.prefs.cachePolicy === 'trim') trimCache(cache, s.prefs.cacheLimit, active(s)?.id)
    }
    if (!s.nativeOutput) s.prefs.output = 'browser'
    if (s.prefs.style !== oldStyle)
      s.styleRecent = [s.prefs.style, ...s.styleRecent.filter((x) => x !== s.prefs.style)].slice(0, 4)
    if ('searchLimit' in c.patch || 'historyLimit' in c.patch) lib.limitHistory()
    if (Object.keys(c.patch).some((k) => k.startsWith('history') && k !== 'historyRepeatMinutes'))
      lib.historyBook.policy()
    if (outputPreference(s.prefs) !== oldPreference) s.deviceMissing = false
    if (!s.prefs.restoreOutput && s.deviceMissing) {
      s.prefs[s.prefs.output === 'browser' ? 'device' : 'nativeDevice'] = ''
      s.deviceMissing = false
    }
    if (routing() !== oldOutput) {
      s.outputFallback = false
      sink.stop('settings')
      s.outputInfo = ''
    }
    if (change?.resetScenes) s.scenes = {}
    if (s.scenes.home && ('blur' in c.patch || 'shade' in c.patch)) {
      if ('blur' in c.patch) s.scenes.home.blur = s.prefs.blur
      if ('shade' in c.patch) s.scenes.home.shade = s.prefs.shade
    }
    if (change?.restore) {
      s.scenes = structuredClone(change.restore.scenes)
      s.wallpaper = change.restore.wallpaper
    }
    if (previousProxy !== s.prefs.proxy) {
      proxy(s.prefs.proxy)
      queries.clearQueries()
    }
    if (
      'script' in c.patch ||
      'romaji' in c.patch ||
      'furigana' in c.patch ||
      'traditionalLyric' in c.patch
    )
      displayLyrics(s, refresh)
    if ('recursive' in c.patch || 'minimum' in c.patch) localLibrary?.sync()
    if (matchFields.some((field) => field in c.patch)) localLibrary?.fill.stop()
    const current = lib.data[active(s)?.id ?? '']
    const rematch = current?.path
      ? ['onlineLyrics', 'localLyricsPriority', 'lyricPreference', 'preferredLyrics']
      : ['crossLyrics', 'preferredLyrics', 'keepWordLyrics', 'excludedLyrics']
    if (current && (current.path || !current.video) && rematch.some((key) => key in c.patch))
      playback.songLyrics.loadSongLyrics(current, true)
    if (c.patch.theme) applyTheme(s, s.prefs.theme)
    if ('concurrency' in c.patch) downloads.pump()
    playback.settings(qualityChanged, autoUpgrade, quality, c.patch.autoSwitch === false)
    player.applySettings(changedWindows())
    return finishCommand()
  }
}
