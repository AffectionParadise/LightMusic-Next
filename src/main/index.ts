import { createMixServices } from './playback/mixServices'
import { createTrackRegistry } from './library/trackRegistry'
import { createUpdateChecks } from './preferences/updateChecks'
import { configureStartup } from './preferences/startup'
import { createPlayerWindows, type Role } from './windows/playerWindows'
import { createPlaybackSession } from './playback/session'
import { createSongLyrics } from './playback/songLyrics'
import {
  createSettingsHandler,
  systemLanguage,
  applyTheme as chooseTheme
} from './preferences/applySettings'
import { createPreferenceTools } from './preferences/tools'
import { createPlaybackToolsHandler } from './playback/toolsActions'
import { createLibraryActions } from './library/actions'
import { createCommandRouter } from './actions/router'
import { connectAudio } from './ipc/audio'
import { connectApplication } from './ipc/application'
import { Connections } from './integrations/connections'
import { createSenderCheck, type MainWindowFor } from './ipc/mainWindow'
import { privateMode } from '../shared/playHistory'
import { LocalLibrary } from './library/localLibrary'
import { MusicCare } from './library/musicCare'
import { MusicImport } from './library/musicImport'
import { setDesktopSearchTransport } from '../services/search/searchApi'
import { createHomeImport } from './library/homeImport'
import {
  app,
  powerSaveBlocker,
  net,
  type BrowserWindow
} from 'electron'
import { createDownloadQueue } from './downloads/createDownloadQueue'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DeveloperRecorder } from './diagnostics/recordings'
import { incident } from './diagnostics/localReports'
import { loadFoliaUsage } from './integrations/foliaAi'
import { restoreFoliaConnection } from './integrations/foliaCommands'
import { PlaybackTools } from './playback/playbackTools'
import { empty, active, type Command, type State } from '../shared/model'
import type { Local } from '../shared/model'
import { applyStartupPreferences, restoreMedia, startSystemControls } from './lifecycle/startupMedia'
import { Output } from '../services/media/wasapi'
import { streamLimit } from '../shared/storage'
import { proxy, trimCache } from './system'
import { createBackgroundShortcuts } from './windows/backgroundShortcuts'
import { FmRecorder } from './playback/fmRecorder'
import { sheetImage } from '../services/catalogue/sheets'
import { playbackEnvironment } from './playback/playbackEnvironment'
import { createStateChannel } from './ipc/stateChannel'
import { QueueEdits } from '../core/queueEdits'
import { Library } from './library/library'
import { Favorites } from './library/favorites'
import { AudioCache } from './playback/mediaBuffer'
import { setupProtocol } from './playback/media'
import { search } from '../services/online'
import { createDirectoryReader } from './downloads/directoryReader'
import { artwork } from '../services/catalogue/discover'
import { createSessionEvents } from './lifecycle/sessionEvents'
import { beforeQuit } from './lifecycle/shutdown'
import { registerAppLifecycle } from './lifecycle/appLifecycle'
import { createServiceShutdown } from './lifecycle/serviceShutdown'
import { analyzeChorus } from './playback/chorusAnalysis'
import { backgroundVideo } from './playback/backgroundVideo'
import { SectionTimeline } from './playback/sectionTimeline'
import type { Downloads } from './downloads/downloads'
import { costs } from './diagnostics/performance'
import { HomeLibrary } from './library/homeLibrary'
import { Podcasts } from '../services/catalogue/podcast'
import { createCatalogueQueries } from './library/catalogueQueries'
import { createFileImports } from './library/fileImports'

const sessionEvents = createSessionEvents()
const queries = createCatalogueQueries(() => lib)
const { browse, memoryRecords } = queries
app.once('will-quit', queries.dispose)
const dir = dirname(fileURLToPath(import.meta.url))
const {
  root,
  appTitle,
  icon,
  debugSnapshot,
  profile,
  renderGpu,
  graphicsAdapter,
  mediaStartup,
  location,
  cache,
  base
} = configureStartup(dir)
let nativeMedia: ReturnType<typeof startSystemControls>
const podcasts = new Podcasts(profile, () => s.prefs)
const home = new HomeLibrary(profile, () => lib.save())
const audioCache = new AudioCache(cache)
const windows = new Map<Role, BrowserWindow>()
const fmRecorder = new FmRecorder((status) => {
  if (!exiting) {
    s.fmRecording = status
    refresh()
  }
})
const recorder = new DeveloperRecorder(profile, app, () => windows.get('main')?.webContents)
// 监视致命异常，但不接管异常或改变退出行为。
process.on('uncaughtExceptionMonitor', (_error, origin) => incident(profile, 'main', origin))
app.on('render-process-gone', (_event, _web, details) => {
  if (incident(profile, 'renderer', details.reason, details.exitCode)) recorder.refreshIncidents(profile)
})
app.on('child-process-gone', (_event, details) => {
  if (incident(profile, details.type === 'GPU' ? 'gpu' : 'utility', details.reason, details.exitCode))
    recorder.refreshIncidents(profile)
})
let exiting = false,
  lib: Library,
  favorites: Favorites,
  localLibrary: LocalLibrary,
  s: State = empty(),
  downloads: Downloads
const addHomeRecording = createHomeImport(() => lib, cache, () => exiting)
const connections = new Connections(
  profile,
  () => s,
  (patch) => {
    Object.assign(s.prefs, patch)
    refresh()
  },
  async (path, entry) => {
    await addHomeRecording(path, entry, entry)
    refresh()
  },
  syncThrottling,
  async (song) => {
    lib.add([song])
    await command({ type: 'play', ids: [song.id], index: 0 })
  },
  (id) => tracks?.catalogueView.art.get(id)
)
function syncThrottling() {
  const main = windows.get('main')?.webContents
  const throttle =
    s.prefs.backgroundThrottling &&
    !player?.needsMotion() &&
    !connections.keepMotion &&
    !(s.mini && s.playing)
  if (!exiting && main && !main.isDestroyed() && main.getBackgroundThrottling() !== throttle)
    main.setBackgroundThrottling(throttle)
}
const tools = new PlaybackTools(
  () => s,
  refresh,
  () => lib.later(),
  (data) => playback.songLyrics.useTemporaryLyrics(data),
  () => lib.data,
  profile,
  () => {
    if (!exiting) app.quit()
  }
)
const queueEdits = new QueueEdits()
const environment = playbackEnvironment(
  powerSaveBlocker,
  () => s,
  () => playback?.toggle(),
  refresh
)
const { sendState, syncSender, resetSender, publish, downloadProgress } = createStateChannel(
  windows,
  () => s,
  () => exiting,
  { queries, audioCache, catalogue: () => tracks.catalogueView }
)
function broadcast(channel: string, value: unknown, aux = false) {
  if (channel === 'state' && value === s && !aux) {
    costs?.count('state.broadcast')
    s.downloadRevision = downloadProgress.reset()
  }
  if (channel === 'clock') nativeMedia?.clock()
  if (channel === 'state' && value === s) {
    s.styleTempo = styleDirector.status?.session === s.session ? styleDirector.status : undefined
    nativeMedia?.sync()
  }
  player?.broadcast(channel, value)
  publish(channel, value, aux)
}
function sharedOutput() {
  return s.prefs.output === 'browser' || !!s.outputFallback
}
function pauseLostOutput() {
  if (s.playing && s.prefs.pauseOnDisconnect) {
    s.playing = false
    s.stopping = false
    playback?.interrupt()
  }
}
function fallbackOutput() {
  pauseLostOutput()
  sink.stop('failure')
  s.outputFallback = true
  s.outputInfo = ''
  refresh()
}
const sink = new Output(root, cache, fallbackOutput, (info) => {
  s.outputInfo = info
  broadcast('state', s)
})
const { mixInstaller, stemSource, styleDirector, foliaScan, autoMix, syncAutoMix, refreshMixFiles } =
  createMixServices({
    root, cache, profile, audioCache, state: () => s, playback: () => playback,
    lookup: (id) => lib.data[id], isExiting: () => exiting, notify: () => broadcast('state', s)
  })
const sectionTimeline = new SectionTimeline({
  key: (track) => track.path || (s.lxPlayback?.used ? '' : audioCache.key(track, playback.currentPrefs())),
  async read(track, key, duration, signal) {
    const input = track.path ? { path: track.path } : await audioCache.completeFile(key, signal)
    if (input && !signal.aborted) return analyzeChorus(root, cache, input, duration, signal)
  }
})
const backgroundKeys = createBackgroundShortcuts(
  () => s,
  () => windows.get('main'),
  () => exiting,
  () => player.bring(),
  () => broadcast('state', s)
)
let timerBlocksNext = false
function refresh() {
  if (exiting) return
  costs?.count('refresh')
  if (process.platform === 'darwin' && app.isReady() && !exiting) player?.refreshDock()
  backgroundKeys.sync()
  environment.sync()
  if (!exiting) {
    const recording = playback.recording()
    sectionTimeline.sync(s, recording, () => {
      syncAutoMix()
      broadcast('state', s)
    })
  }
  queueEdits.sync(s)
  lib.queueSave = queueEdits.save
  if (s.startupGpu !== undefined) {
    recorder.observe(s)
    s.gpuSaveFailed = renderGpu.sync(s.prefs.gpuPreference) === false
    s.smtcSaveFailed = !mediaStartup.sync(s.prefs.nativeSmtc)
    syncThrottling()
  }
  if (!s.playing || s.deferred || s.error) lib.listening.resetClock()
  playback.sync()
  player.sync()
  timerBlocksNext = tools.sleep.blocked
  const next = timerBlocksNext
    ? undefined
    : queueEdits.order.peek(s.queue, s.current, s.prefs.mode, 1, true)
  s.nextKey = next
  s.next = s.queue.find((x) => x.key === next)?.id
  playback.syncNext(next)
  syncAutoMix()
  broadcast('state', s)
  lib.later('refresh')
}
const musicCare = new MusicCare()
const musicImport = new MusicImport()
let fileImports: ReturnType<typeof createFileImports>
let directories: ReturnType<typeof createDirectoryReader>
const isExiting = () => exiting
const trusted = createSenderCheck(windows, base, isExiting)
const mainWindow = () => windows.get('main')
let playback: ReturnType<typeof createPlaybackSession>
let player: ReturnType<typeof createPlayerWindows>
let router: ReturnType<typeof createCommandRouter>
let tracks: ReturnType<typeof createTrackRegistry>
let updates: ReturnType<typeof createUpdateChecks>
let ipc: ReturnType<typeof connectApplication> | undefined
function command(c: Command, fromDownload = false): Promise<string> {
  return router.dispatch(c, fromDownload)
}
function finishCommand() {
  if (s.current && !s.queue.some((e) => e.key === s.current)) playback.select('')
  refresh()
  return ''
}
function connect() {
  const windowFor: MainWindowFor = (event) => (trusted(event, true) ? mainWindow() : undefined)
  const { select } = playback
  const { catalogueView, putSongs, restoreCovers, registeredCover, trackArtwork } = tracks
  const { reportUpdate, runUpdate, scheduleUpdateReminder } = updates
  const applyTheme = (id: string) => chooseTheme(s, id)
  const settings = createSettingsHandler({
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
  })
  const library = createLibraryActions({
    lib,
    refresh,
    command,
    cache,
    localLibrary,
    favorites,
    queueEdits,
    fileImports,
    putSongs,
    playback,
    queries,
    catalogueView,
    finishCommand,
    root,
    musicCare,
    musicImport,
    hasCover: (id) => !!registeredCover(id),
    restoreCovers,
    restorePreferences: restoreImportedPreferences,
    restart: () => {
      exiting = true
      app.relaunch()
      app.exit(0)
    }
  })
  const preferences = createPreferenceTools({
    lib,
    command,
    refresh,
    cache,
    profile,
    audioCache,
    sink,
    mixInstaller,
    autoMix,
    queries,
    connections,
    broadcast,
    root,
    reportUpdate,
    runUpdate,
    finishCommand,
    applyTheme,
    syncAutoMix,
    graphicsAdapter,
    location,
    select
  })
  const toolActions = createPlaybackToolsHandler({
    lib,
    tools,
    refresh,
    styleDirector,
    applyTheme,
    playback,
    cache,
    queries,
    home,
    addHomeRecording,
    fmRecorder,
    podcasts
  })
  router = createCommandRouter({
    lib,
    refresh,
    isExiting,
    command,
    directories,
    putSongs,
    cache,
    downloads,
    playback,
    favorites,
    tools,
    queueEdits,
    finishCommand,
    player,
    mainWindow: () => mainWindow()!,
    settings,
    library,
    preferences,
    toolActions
  })
  connectAudio({
    lib,
    refresh,
    broadcast,
    windowFor,
    playback,
    tools,
    sink,
    connections,
    foliaScan,
    autoMix,
    stemSource,
    sectionTimeline,
    syncAutoMix,
    fallbackOutput,
    pauseLostOutput,
    sharedOutput,
    timerBlocksNext: () => timerBlocksNext
  })
  ipc = connectApplication({
    lib,
    refresh,
    isExiting,
    command,
    trusted,
    windows,
    profile,
    root,
    cache,
    playback,
    recorder,
    mixInstaller,
    queries,
    catalogueView,
    localLibrary,
    fileImports,
    putSongs,
    connections,
    player,
    windowFor,
    router,
    sendState,
    syncSender,
    debugSnapshot,
    trackArtwork
  })
  return ipc.sourceAccounts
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

const stopServices = createServiceShutdown(() => {
  exiting = true
}, [
  [
    () => sessionEvents.dispose(),
    () => nativeMedia?.close(),
    () => directories?.cancel(),
    () => lib?.historyBook.finish('interrupted'),
    () => backgroundKeys.release(),
    () => fmRecorder.stop(),
    () => recorder.close(),
    () => musicCare.close(),
    () => musicImport.stop(),
    () => localLibrary?.close(),
    () => environment.close(),
    () => playback?.close(),
    () => player?.close(),
    () => connections.stop(),
    () => home.cancel(),
    () => podcasts.cancel(),
    () => tools.close(),
    () => sink.stop(),
    () => downloadProgress.reset(),
    () => updates?.close(),
    () => tracks?.close(),
    () => ipc?.dispose()
  ],
  [
    () => {
      if (!lib) return
      sectionTimeline.stop()
      foliaScan.stop()
      autoMix.stop()
      stemSource.stop()
      mixInstaller.cancel()
      audioCache.clear()
      const { cachePolicy, cacheLimit } = s.prefs
      if (cachePolicy !== 'manual')
        trimCache(cache, cachePolicy === 'exit' ? 0 : cacheLimit, '', cachePolicy === 'overflow')
      downloads?.shutdown()
    }
  ]
])

registerAppLifecycle(app, {
  bring: () => {
    if (windows.size) player.bring()
  },
  listen: () => backgroundKeys.listen(),
  beforeQuit: beforeQuit({
    isExiting,
    stop: stopServices,
    save: () => lib?.finish(),
    saved: () => player?.closeAfterSave(),
    quit: () => app.quit()
  }),
  start: () => app
    .whenReady()
    .then(async () => {
      if (exiting) return
      setDesktopSearchTransport((url, init) => net.fetch(url, { ...init, credentials: 'omit' }))
      const cleanStreams = audioCache.cleanPreviousSession()
      let startupSongs: Local[] = []
      lib = new Library(profile, (songs) => {
        startupSongs = songs
      })
      s = lib.s
      tracks = createTrackRegistry({ lib, refresh, isExiting, broadcast, cache, queries })
      updates = createUpdateChecks({ lib, root, profile, isExiting, broadcast, mainWindow })
      const { reportUpdate } = updates
      const { catalogueView, putSongs, registeredCover, directoryArt, restoreCovers, repairStartupTracks } =
        tracks
      const { avatars, galleryArt } = catalogueView
      const songLyrics = createSongLyrics({ s, refresh, memoryRecords })
      player = createPlayerWindows({
        lib,
        refresh,
        broadcast,
        isExiting,
        command,
        base,
        dir,
        root,
        recorder,
        reportUpdate,
        tools,
        windows,
        icon,
        appTitle,
        sendState,
        resetSender,
        syncThrottling,
        stopPlayback: () => {
          playback.detachRenderer()
          sink.stop()
          ipc?.stopStage?.()
        }
      })
      const { bring, createTray, trayActions, show, material } = player
      playback = createPlaybackSession({
        lib,
        refresh,
        broadcast,
        isExiting,
        dir,
        tools,
        queueEdits,
        sink,
        styleDirector,
        autoMix,
        foliaScan,
        songLyrics,
        mainWindow,
        bring,
        sharedOutput
      })
      const { select } = playback
      sessionEvents.observeAccounts(lib, () => broadcast('state', s))
      loadFoliaUsage(profile)
      restoreFoliaConnection(s.prefs)
      const backdrop = await backgroundVideo.restore(profile)
      if (exiting) return
      s.videoBackdropFile = backdrop
      systemLanguage(s)
      sessionEvents.observeLanguage(s, trayActions, refresh)
      s.mixFolder = mixInstaller.name
      const inventory = refreshMixFiles(true).catch(() => undefined)
      queueEdits.reset(s, lib.queueSave)
      queueEdits.sync(s)
      lib.queueSave = queueEdits.save
      favorites = new Favorites(lib, () => {
        if (exiting) return
        player.refreshTray()
        broadcast('state', s)
      })
      fileImports = createFileImports(lib, favorites, cache, refresh)
      s.appVersion = app.getVersion()
      localLibrary = new LocalLibrary(lib, cache, refresh, search)
      s.startupGpu = renderGpu.active
      s.startupGpuOverride = renderGpu.override
      s.startupSmtc = mediaStartup.active
      s.mediaBackend = mediaStartup.active && s.prefs.nativeSmtc ? 'starting' : 'chromium'
      recorder.observe(s)
      s.home = home.view
      await Promise.all([podcasts.init(), inventory, cleanStreams])
      if (exiting) return
      await restoreMedia({
        lib, podcasts, profile, isExiting,
        prepareDesktop: () => sessionEvents.prepareDesktop(s, tools.sleep.clock, icon, () => {
          if (windows.size) bring()
        }),
        repairTracks: () => repairStartupTracks(startupSongs)
      })
      if (exiting) return
      applyStartupPreferences(lib, audioCache, cache)
      downloads = createDownloadQueue({
        lib, refresh, playback, mainWindow, isExiting, downloadProgress
      })
      directories = createDirectoryReader(lib, catalogueView, browse, downloads, putSongs, refresh)
      restoreCovers(startupSongs)
      startupSongs = []
      if (s.jobs.some((j) => j.state === '等待中')) setImmediate(() => downloads.pump())
      localLibrary.sync()
      setupProtocol(
        root,
        cache,
        playback.protocol.get,
        (id) =>
          id.startsWith('local-')
            ? artwork(lib.data[id.slice(6)]?.localMatch?.cover)
            : id.startsWith('avatar-account-')
              ? sourceAccounts.avatar(id)
              : registeredCover(id) || avatars.get(id) || galleryArt.get(id) || sheetImage(id),
        playback.protocol.prefs,
        playback.protocol.quality,
        playback.protocol.watch,
        audioCache,
        profile,
        (t, response, session, delivered) => autoMix.observe(t, response, session, s, delivered),
        playback.protocol.prepareNext,
        (source) => sourceAccounts.startupCheck(source),
        (id, signal) => directoryArt.recover(id, signal),
        (id, req) => connections.streamSong(id, req),
        (id, session, job) => {
          const pending = styleDirector.status
          if (
            playback.external ||
            pending?.job !== job ||
            pending?.session !== s.session ||
            s.session !== session ||
            active(s)?.id !== id ||
            privateMode(s) ||
            s.privateTrack
          )
            return
          return s.prefs.foliaDisplay.director?.detection?.online ? 'online' : 'cached'
        }
      )
      const sourceAccounts = connect()
      connections.start()
      if (s.current) select(s.current, s.prefs.autoResume && !active(s)?.video, s.time, { startup: true })
      sessionEvents.observeTheme(s, refresh)
      // 首个渲染进程须避开托盘初始化断点，建窗后暂停启动可使 Chromium 停在 about:blank。
      if (debugSnapshot) {
        createTray()
        trayActions()
      }
      show('main')
      nativeMedia = startSystemControls({
        lib, command, isExiting, mediaStartup, notify: () => broadcast('state', s)
      })
      sourceAccounts.restore()
      material()
      if (!debugSnapshot) createTray()
      player.start()
      if (!debugSnapshot) trayActions()
      if (s.desktop) show('desktop')
      if (s.mini) show('mini')
      updates.start()
    })
    .catch((e) => {
      if (exiting) return
      console.error(e)
      app.exit(1)
    })
})
