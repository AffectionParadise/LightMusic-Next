import type { BrowserWindow } from 'electron'
import type { QueueEdits } from '../../core/queueEdits'
import type { Podcasts } from '../../services/catalogue/podcast'
import type { Output } from '../../services/media/wasapi'
import type { Downloads } from '../downloads/downloads'
import type { createDirectoryReader } from '../downloads/directoryReader'
import type { Connections } from '../integrations/connections'
import type { createCatalogueQueries } from '../library/catalogueQueries'
import type { Favorites } from '../library/favorites'
import type { createFileImports } from '../library/fileImports'
import type { createHomeImport } from '../library/homeImport'
import type { HomeLibrary } from '../library/homeLibrary'
import type { Library } from '../library/library'
import type { LocalLibrary } from '../library/localLibrary'
import type { MusicCare } from '../library/musicCare'
import type { MusicImport } from '../library/musicImport'
import type { createTrackRegistry } from '../library/trackRegistry'
import type { FmRecorder } from '../playback/fmRecorder'
import type { AudioCache } from '../playback/mediaBuffer'
import type { createMixServices } from '../playback/mixServices'
import type { PlaybackTools } from '../playback/playbackTools'
import type { PlaybackSession } from '../playback/session'
import type { configureStartup } from '../preferences/startup'
import type { createUpdateChecks } from '../preferences/updateChecks'
import type { PlayerWindows } from '../windows/playerWindows'
import { streamLimit } from '../../shared/storage'
import { createCommandRouter, type CommandRouter } from '../actions/router'
import { createLibraryActions } from '../library/actions'
import { createPlaybackToolsHandler } from '../playback/toolsActions'
import { createSettingsHandler, systemLanguage, applyTheme as chooseTheme } from '../preferences/applySettings'
import { createPreferenceTools } from '../preferences/tools'
import { proxy } from '../system'

type CommandServices = {
  lib: Library
  refresh: () => void
  isExiting: () => boolean
  restart: () => void
  mainWindow: () => BrowserWindow
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  tracks: Pick<ReturnType<typeof createTrackRegistry>, 'catalogueView' | 'putSongs' | 'restoreCovers' | 'registeredCover'>
  updates: Pick<ReturnType<typeof createUpdateChecks>, 'reportUpdate' | 'runUpdate' | 'scheduleUpdateReminder'>
  queries: ReturnType<typeof createCatalogueQueries>
  directories: ReturnType<typeof createDirectoryReader>
  downloads: Downloads
  localLibrary: LocalLibrary
  fileImports: ReturnType<typeof createFileImports>
  favorites: Favorites
  musicCare: MusicCare
  musicImport: MusicImport
  home: HomeLibrary
  addHomeRecording: ReturnType<typeof createHomeImport>
  podcasts: Podcasts
  fmRecorder: FmRecorder
  playback: PlaybackSession
  player: PlayerWindows
  connections: Connections
  queueEdits: QueueEdits
  tools: PlaybackTools
  audioCache: AudioCache
  sink: Output
  startup: Pick<ReturnType<typeof configureStartup>, 'root' | 'cache' | 'profile' | 'graphicsAdapter' | 'location'>
  mix: Pick<ReturnType<typeof createMixServices>, 'mixInstaller' | 'autoMix' | 'styleDirector' | 'syncAutoMix'>
}

// 领域处理器只接收各自需要的依赖，递归命令仍经过同一个分派器。
export function assembleCommands({
  lib, refresh, isExiting, restart, mainWindow, broadcast, tracks, updates, queries,
  directories, downloads, localLibrary, fileImports, favorites, musicCare, musicImport,
  home, addHomeRecording, podcasts, fmRecorder, playback, player, connections, queueEdits,
  tools, audioCache, sink, startup, mix
}: CommandServices): CommandRouter {
  const s = lib.s
  const { root, cache, profile, graphicsAdapter, location } = startup
  const { mixInstaller, autoMix, styleDirector, syncAutoMix } = mix
  const { catalogueView, putSongs, restoreCovers, registeredCover } = tracks
  const { reportUpdate, runUpdate, scheduleUpdateReminder } = updates
  const command: CommandRouter['dispatch'] = (c, fromDownload) => router.dispatch(c, fromDownload)
  const applyTheme = (id: string) => chooseTheme(s, id)
  function finishCommand() {
    if (!isExiting()) {
      if (s.current && !s.queue.some(e => e.key === s.current)) playback.select('')
      refresh()
    }
    return ''
  }
  function restoreImportedPreferences(packed: boolean) {
    systemLanguage(s)
    player.restore(packed)
    if (!packed) return
    audioCache.setLimit(streamLimit(s.prefs))
    if (!s.prefs.diskCache) audioCache.clear()
    else audioCache.clearMemory()
    proxy(s.prefs.proxy)
    queries.clearQueries()
  }
  const shared = { lib, refresh, cache, queries }
  const settings = createSettingsHandler({
    ...shared, styleDirector, audioCache, scheduleUpdateReminder, localLibrary,
    downloads, sink, player, playback, finishCommand
  })
  const library = createLibraryActions({
    ...shared, command, localLibrary, favorites, queueEdits, fileImports, putSongs, playback,
    catalogueView, finishCommand, root, musicCare, musicImport, restart, restoreCovers,
    hasCover: id => !!registeredCover(id),
    restorePreferences: restoreImportedPreferences
  })
  const preferences = createPreferenceTools({
    ...shared, command, profile, audioCache, sink, mixInstaller, autoMix, connections, broadcast,
    root, reportUpdate, runUpdate, finishCommand, applyTheme, syncAutoMix, graphicsAdapter,
    location, select: playback.select
  })
  const toolActions = createPlaybackToolsHandler({
    ...shared, tools, styleDirector, applyTheme, playback, home, addHomeRecording, fmRecorder, podcasts
  })
  const router: CommandRouter = createCommandRouter({
    lib, refresh, isExiting, command, directories, putSongs, cache, downloads, playback,
    favorites, tools, queueEdits, finishCommand, player, mainWindow, settings, library,
    preferences, toolActions
  })
  return router
}
