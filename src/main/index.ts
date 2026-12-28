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
import type { MainWindowFor } from './ipc/mainWindow'
import { privateMode } from '../shared/playHistory'
import { LocalLibrary } from './library/localLibrary'
import { MusicCare } from './library/musicCare'
import { MusicImport } from './library/musicImport'
import { setDesktopSearchTransport } from '../services/search/searchApi'
import { appendUnique } from '../core/lists'
import {
  app,
  nativeTheme,
  powerMonitor,
  powerSaveBlocker,
  net,
  type BrowserWindow,
  Menu,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent
} from 'electron'
import { Notification } from 'electron'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DeveloperRecorder } from './diagnostics/recordings'
import { incident } from './diagnostics/localReports'
import { loadFoliaUsage } from './integrations/foliaAi'
import { restoreFoliaConnection } from './integrations/foliaCommands'
import { StemSource } from './playback/stemSource'
import { hasNative } from './playback/foliaNative'
import { FoliaScanController } from './playback/foliaScan'
import { PlaybackTools } from './playback/playbackTools'
import { empty, active, type Command, type Clock, type State } from '../shared/model'
import type { Local } from '../shared/model'
import { registerSystemMedia } from './integrations/systemMediaControls'
import { Output } from '../services/media/wasapi'
import { streamLimit } from '../shared/storage'
import { proxy, trimCache } from './system'
import { backgroundCommands } from './windows/commandShortcuts'
import { FmRecorder } from './playback/fmRecorder'
import { sheetImage } from '../services/catalogue/sheets'
import { startPreferences } from '../core/behavior'
import { playbackEnvironment } from './playback/playbackEnvironment'
import { isSingleRepeat } from '../core/queue'
import { QueueSender } from '../core/queueTransfer'
import { QueueEdits } from '../core/queueEdits'
import { Library } from './library/library'
import { Favorites } from './library/favorites'
import { restoreLx } from './integrations/lx'
import { AudioCache } from './playback/mediaBuffer'
import { scan, setupProtocol } from './playback/media'
import { lyrics, search } from '../services/online'
import { createDirectoryReader } from './downloads/directoryReader'
import { artwork } from '../services/catalogue/discover'
import { installedSources } from '../shared/sources'
import { listener, onListenerChange } from '../services/integrations/sourceAccount'
import { analyzeChorus } from './playback/chorusAnalysis'
import { MixInstaller } from './playback/mixInstaller'
import { backgroundVideo } from './playback/backgroundVideo'
import { AutoMix } from './playback/autoMix'
import { SectionTimeline } from './playback/sectionTimeline'
import { Downloads } from './downloads/downloads'
import { DownloadProgress } from './downloads/progress'
import { costs } from './diagnostics/performance'
import { HomeLibrary } from './library/homeLibrary'
import { expireEpisodes } from '../services/library/episodeRetention'
import { Podcasts } from '../services/catalogue/podcast'
import { StyleDirector } from './playback/styleDirector'
import { estimateTempo } from '../shared/foliaDirector'
import { createCatalogueQueries } from './library/catalogueQueries'
import { createFileImports } from './library/fileImports'

const queries = createCatalogueQueries(() => lib)
const { browse, browseCache, summaryCache, memoryRecords } = queries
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
let nativeMedia: ReturnType<typeof registerSystemMedia> | undefined
const podcasts = new Podcasts(profile, () => s.prefs)
const home = new HomeLibrary(profile, () => lib.save())
const audioCache = new AudioCache(cache)
const windows = new Map<Role, BrowserWindow>()
const downloadProgress = new DownloadProgress((batch) => {
  const main = windows.get('main')
  if (!exiting && main && !main.isDestroyed() && !main.webContents.isDestroyed())
    main.webContents.send('download-progress', batch)
})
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
async function addHomeRecording(
  path: string,
  entry: { title: string; artist: string; album: string },
  serverSong?: import('../shared/connections').ImportedSong
) {
  const [item] = await scan([path], { ...s.prefs, minimum: 0, recursive: false }, cache)
  const list = s.lists.find((l) => l.id === 'local')
  if (!item || !list || !(item.duration > 0)) throw Error('badData')
  item.title = entry.title || item.title
  item.artist = entry.artist || item.artist
  item.album = entry.album || item.album
  if (serverSong) {
    const previous = lib.data[item.id]
    item.lyric ||= previous?.lyric || serverSong.lyric
    item.translation ||=
      previous?.translation || (item.lyric === serverSong.lyric ? serverSong.translation : undefined)
    item.remote = { ...item.remote, navidrome: true }
  }
  lib.add([item])
  list.ids = appendUnique(list.ids, [item.id])
}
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
const queueSenders = new WeakMap<BrowserWindow, QueueSender>()
let performanceSequence = 0
function stateFor(w: BrowserWindow) {
  let sender = queueSenders.get(w)
  if (!sender) {
    sender = new QueueSender()
    queueSenders.set(w, sender)
  }
  const end = costs?.start('state.encode')
  const packet = sender.send(s)
  end?.()
  if (costs) {
    costs.gauge('queue', s.queue.length)
    costs.gauge(
      'lists.ids',
      s.lists.reduce((n, l) => n + l.ids.length, 0)
    )
    costs.gauge('jobs.active', s.jobs.filter((job) => job.state === '下载中').length)
    costs.gauge('cache.pages', browseCache.size)
    costs.gauge('cache.details', summaryCache.size)
    costs.gauge('cache.estimated', browseCache.estimatedBytes + summaryCache.estimatedBytes)
    costs.gauge('cache.art', tracks.catalogueView.art.size)
    costs.gauge('cache.entities', tracks.catalogueView.entities.size)
    const metrics = audioCache.metrics()
    costs.gauge('audio.reserved', metrics.reservedBytes)
    costs.gauge('audio.replay', metrics.replayBytes)
    const role = [...windows].find(([, window]) => w === window)?.[0]
    if (role) costs.count('state.' + role)
    costs.count('queueBase' in packet ? 'state.delta' : 'state.base')
    if ('catalogPages' in packet)
      for (const page of packet.catalogPages) costs.count('state.catalogBytes', page.byteLength)
    costs.gauge('state.sequence', ++performanceSequence)
    return { ...packet, performanceSequence }
  }
  return packet
}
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
  // 初始状态由渲染端拉取。此前广播尚无人接收，队列重新同步时还会重复编码整个目录。
  for (const [role, w] of windows)
    if (
      !w.isDestroyed() &&
      (channel !== 'state' || value !== s || queueSenders.has(w)) &&
      (!aux || role !== 'main') &&
      (role === 'main' || w.isVisible())
    )
      w.webContents.send(
        channel,
        channel === 'state' && value === s
          ? stateFor(w)
          : role === 'mini' && channel === 'clock'
            ? { ...(value as Clock), bins: [], peak: 0 }
            : value
      )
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
const mixInstaller = new MixInstaller(
  profile,
  (status) => {
    s.mixInstall = status
    if (status?.state !== 'downloading') void refreshMixFiles()
    if (status?.state === 'done') {
      autoMix.invalidate()
      syncAutoMix()
    }
    if (!exiting) broadcast('state', s)
  },
  fetch,
  hasNative()
)
const stemSource = new StemSource(root, cache, () => mixInstaller.dir)
const styleDirector = new StyleDirector()
const foliaScan = new FoliaScanController(
  root,
  cache,
  () => mixInstaller.dir,
  () => {
    const scan = s.foliaScan
    if (
      scan?.session === s.session &&
      scan.data?.beatTimes.length &&
      s.prefs.foliaDisplay.director?.strategy === 'bpm'
    )
      styleDirector.measured(s.prefs, s.session, estimateTempo(scan.data.beatTimes))
    if (!exiting) broadcast('state', s)
  },
  {
    key: (track) => (s.lxPlayback?.used ? '' : audioCache.key(track, playback.currentPrefs(), true)),
    read: (key, signal) => audioCache.mixInput(key, signal)
  }
)
const autoMix = new AutoMix(
  root,
  cache,
  () => mixInstaller.dir,
  audioCache,
  () => broadcast('state', s),
  async (track, signal) => (await lyrics(track, signal))?.lyric
)
async function refreshMixFiles() {
  const dir = mixInstaller.dir
  const sizes = await mixInstaller.inventory()
  if (!exiting && dir === mixInstaller.dir) {
    const changed = s.mixFiles?.[4] !== sizes[4]
    s.mixFiles = sizes
    if (changed || s.prefs.foliaAnalysis) syncAutoMix()
    broadcast('state', s)
  }
}
function syncAutoMix() {
  const local = playback.recording()
  if (!exiting && (!stemSource.active(s, local) || s.prefs.foliaAnalysis !== true)) foliaScan.sync(s, local)
  if (!exiting) mixInstaller.ensureNeural(s.prefs, s.mixFiles)
  const fade = s.prefs.transition === 'crossfade' && isSingleRepeat(s)
  if (
    !exiting &&
    (fade ||
      autoMix.preparingFade ||
      s.repeatFade ||
      s.prefs.transition === 'automix' ||
      s.autoMix ||
      s.mixDevices)
  ) {
    autoMix.sync(s, local, isSingleRepeat(s) ? local : lib.data[s.next ?? ''], playback.currentPrefs())
  }
}
const sectionTimeline = new SectionTimeline({
  key: (track) => track.path || (s.lxPlayback?.used ? '' : audioCache.key(track, playback.currentPrefs())),
  async read(track, key, duration, signal) {
    const input = track.path ? { path: track.path } : await audioCache.completeFile(key, signal)
    if (input && !signal.aborted) return analyzeChorus(root, cache, input, duration, signal)
  }
})
const backgroundKeys = backgroundCommands((id) => {
  if (exiting || !s.prefs.shortcutsOn || !s.prefs.commandKeys[id]?.global) return
  const main = windows.get('main')
  if (!main || main.isDestroyed()) return
  if (
    ![
      'toggle',
      'play',
      'pause',
      'stop',
      'previous',
      'next',
      'rewind',
      'forward',
      'mute',
      'volumeUp',
      'volumeDown',
      'like',
      'jot',
      'desktop',
      'mini',
      'island',
      'mark',
      'repeatLine',
      'clearLoop',
      'loop',
      'repeat',
      'sequence',
      'repeatOne',
      'shuffle'
    ].includes(id)
  )
    player.bring()
  syncBackgroundKeys()
  main.webContents.send('command-shortcut', id)
})
function syncBackgroundKeys() {
  if (exiting || !app.isReady()) return
  const failed = backgroundKeys.sync(s.prefs)
  const received = backgroundKeys.received
  if (
    (s.shortcutFailures || []).join() !== failed.join() ||
    (s.shortcutReceived || []).join() !== received.join()
  ) {
    s.shortcutFailures = failed
    s.shortcutReceived = received
    broadcast('state', s)
  }
}
let timerBlocksNext = false
function refresh() {
  if (exiting) return
  costs?.count('refresh')
  if (process.platform === 'darwin' && app.isReady() && !exiting) player?.refreshDock()
  syncBackgroundKeys()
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
function trusted(event: IpcMainEvent | IpcMainInvokeEvent, main = false) {
  if (exiting || event.sender.isDestroyed()) return false
  const frame = event.senderFrame
  if (!frame || frame !== event.sender.mainFrame || frame.url.split('#')[0] !== base.split('#')[0])
    return false
  return [...windows].some(([role, w]) => w.webContents === event.sender && (!main || role === 'main'))
}

const isExiting = () => exiting
const mainWindow = () => windows.get('main')
let playback: ReturnType<typeof createPlaybackSession>
let player: ReturnType<typeof createPlayerWindows>
let router: ReturnType<typeof createCommandRouter>
let tracks: ReturnType<typeof createTrackRegistry>
let updates: ReturnType<typeof createUpdateChecks>
let ipc: ReturnType<typeof connectApplication> | undefined
function sendState(w: BrowserWindow) {
  if (!exiting && !w.isDestroyed() && queueSenders.has(w)) w.webContents.send('state', stateFor(w))
}
function syncSender(w: BrowserWindow) {
  queueSenders.delete(w)
  w.webContents.send('state', stateFor(w))
}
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
  const { catalogueView, putSongs, restoreCovers, registeredCover } = tracks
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
    syncSender,
    debugSnapshot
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

if (!app.requestSingleInstanceLock()) app.quit()
else {
  // 最终退出事件后调试器仍可能保持附加，此时所有窗口已关闭，曲库也已写完。
  app.once('quit', () => app.releaseSingleInstanceLock())
  app.on('second-instance', () => {
    if (windows.size) player.bring()
  })
  app.on('browser-window-focus', syncBackgroundKeys)
  app.on('browser-window-blur', () => setImmediate(syncBackgroundKeys))
  let savingOnExit = false
  app.on('before-quit', (event) => {
    if (savingOnExit) return event.preventDefault()
    if (exiting) return
    exiting = true
    nativeMedia?.close()
    directories?.cancel()
    lib?.historyBook.finish('interrupted')
    backgroundKeys.release()
    fmRecorder.stop()
    recorder.close()
    musicCare.close()
    musicImport.stop()
    localLibrary?.close()
    environment.close()
    playback?.close()
    player?.close()
    connections.stop()
    home.cancel()
    podcasts.cancel()
    tools.close()
    sink.stop()
    downloadProgress.reset()
    updates?.close()
    tracks?.close()
    ipc?.dispose()
    if (lib) {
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
      event.preventDefault()
      savingOnExit = true
      void lib
        .finish()
        .then(
          () => {
            player?.closeAfterSave()
          },
          () => {
            console.error('无法保存曲库，请检查磁盘空间与写入权限')
          }
        )
        .finally(() => {
          savingOnExit = false
          app.quit()
        })
    }
  })
  app
    .whenReady()
    .then(async () => {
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
        resetSender: (w) => queueSenders.delete(w),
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
      const historyAccounts = () =>
        lib.historyBook.setAccounts(installedSources, (source) => listener(source)?.user.id)
      historyAccounts()
      const stopHistoryAccounts = onListenerChange(() => {
        if (!exiting && historyAccounts()) {
          broadcast('state', s)
          lib.later()
        }
      })
      app.once('will-quit', stopHistoryAccounts)
      loadFoliaUsage(profile)
      restoreFoliaConnection(s.prefs)
      s.videoBackdropFile = await backgroundVideo.restore(profile)
      if (exiting) return
      systemLanguage(s)
      app.on('browser-window-focus', () => {
        if (exiting || !s.prefs.languageSystem) return
        const previous = s.prefs.language
        systemLanguage(s)
        if (s.prefs.language !== previous) {
          trayActions()
          refresh()
        }
      })
      s.mixFolder = mixInstaller.name
      const inventory = mixInstaller.inventory().catch(() => undefined)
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
      const [, mixFiles] = await Promise.all([podcasts.init(), inventory, cleanStreams])
      if (exiting) return
      if (mixFiles) s.mixFiles = mixFiles
      s.podcasts = podcasts.view()
      if (podcasts.cleanup) {
        await expireEpisodes(
          profile,
          s,
          lib.data,
          (file) => shell.trashItem(file),
          () => podcasts.cleanup
        )
        lib.later()
      }
      powerMonitor.on('suspend', () => tools.sleep.clock.suspend())
      powerMonitor.on('resume', () => tools.sleep.clock.resume())
      s.nativeOutput = process.platform === 'win32'
      s.softwareGraphics =
        app.commandLine.hasSwitch('disable-gpu') ||
        !app.isHardwareAccelerationEnabled() ||
        /disabled|software|unavailable/.test(app.getGPUFeatureStatus().gpu_compositing)
      if (!s.nativeOutput) s.prefs.output = 'browser'
      if (process.platform === 'darwin') {
        app.dock?.setIcon(icon)
        Menu.setApplicationMenu(
          Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
        )
        app.on('activate', () => {
          if (windows.size) bring()
        })
      }
      await restoreLx(profile, s)
      await repairStartupTracks(startupSongs)
      if (exiting) return
      startPreferences(s.prefs)
      audioCache.setLimit(streamLimit(s.prefs))
      if (s.prefs.startup !== 'restore') s.mini = s.prefs.startup === 'mini'
      lib.setDownloadFolders(lib.folder || join(app.getPath('downloads'), 'LightMusic'), lib.videoFolder)
      proxy(s.prefs.proxy)
      if (s.prefs.cachePolicy === 'trim') trimCache(cache, s.prefs.cacheLimit)
      downloads = new Downloads(
        lib,
        refresh,
        (track) =>
          active(s)?.id === track.id
            ? {
                duration: track.duration || (!playback.replacement ? s.duration : 0),
                replacement: playback.replacement,
                quality: s.actualQuality
              }
            : undefined,
        () => windows.get('main')?.webContents,
        () => {
          if (exiting) return
          if (s.prefs.downloadAfter === 'folder') void shell.openPath(lib.folder)
          if (s.prefs.downloadAfter === 'notify' && Notification.isSupported())
            new Notification({
              title: 'LightMusic',
              body: s.prefs.language === 'en' ? 'Download queue finished' : '下载队列已结束'
            }).show()
        },
        process.env.LIGHTMUSIC_LEGACY_PROGRESS === '1' ? undefined : (job) => downloadProgress.update(job)
      )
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
      s.dark = nativeTheme.shouldUseDarkColors
      nativeTheme.on('updated', () => {
        s.dark = nativeTheme.shouldUseDarkColors
        refresh()
      })
      // 首个渲染进程须避开托盘初始化断点，建窗后暂停启动可使 Chromium 停在 about:blank。
      if (debugSnapshot) {
        createTray()
        trayActions()
      }
      show('main')
      if (s.mediaBackend === 'starting') {
        nativeMedia = registerSystemMedia(
          () => s,
          (action) => void command(action),
          (status) => {
            if (exiting) return
            s.mediaBackend = status
            if (status === 'failed') {
              s.prefs.nativeSmtc = false
              s.smtcSaveFailed = !mediaStartup.sync(false)
              lib.later()
            }
            broadcast('state', s)
          }
        )
      } else s.smtcSaveFailed = !mediaStartup.sync(s.prefs.nativeSmtc)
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
      console.error(e)
      app.exit(1)
    })
}
