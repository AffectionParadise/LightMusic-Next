import { dashTier, isBiliDetailTerm } from '../shared/bili'
import { Connections } from './integrations/connections'
import { effectProfile, tunePatch } from '../shared/effectProfiles'
import { rasterMime } from '../shared/picture'
import { responseBytes as boundedBytes } from '../services/media/remote'
import { browsePaused } from '../core/browseMemory'
import { libraryPage } from '../core/libraryPage'
import { historyAction } from './library/historyActions'
import { privateMode, validHistoryScope } from '../shared/playHistory'
import { isoDay,validQuery } from '../core/listeningRange'
import { manageCatalogs, scanOptions } from './library/catalogs'
import { neteaseDetails } from '../services/catalogue/neteaseDetails'
import { albumByline, releaseDate } from '../shared/albumDate'
import { LocalLibrary } from './library/localLibrary'
import { matchSelection } from './library/metadataFill'
import { needsContainerCheck, restoreContainer } from './library/audioRepair'
import { MusicCare } from './library/musicCare'
import { MusicImport } from './library/musicImport'
import { matchFields } from '../shared/localLibrary'
import { ask, answerDecision, connectDecisions, disconnectDecisions } from './decision'
import { isXmLive } from '../shared/ximalaya'
import { fontList, importFonts, removeFont, installedFamilies } from './preferences/fontLibrary'
import { setDesktopSearchTransport } from '../services/search/searchApi'
import { preferredAudio, streamTier, deliveredLevel, type AudioLevel, type SourceProbe } from '../shared/quality'
import { inspectSourceQuality } from '../core/sourceQuality'
import { belowPreference, chooseRendition } from '../core/playbackChoice'
import { editList, appendUnique, jotTracks, replaceListIds, scratchpadLimit } from '../core/lists'
import {
  app,
  nativeTheme,
  powerMonitor,
  powerSaveBlocker,
  net,
  nativeImage,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  Tray,
  protocol,
  shell,
  screen,
  type IpcMainEvent,
  type IpcMainInvokeEvent
} from 'electron'
import { acceptsJob } from '../shared/download'
import { directoryKind } from '../shared/directoryDownload'
import { readDirectory, directoryCandidates, directoryLimit } from './downloads/directoryDownload'
import type { DirectoryRequest } from '../shared/downloadCenter'
import { canManage,jobProgress } from '../shared/downloadCenter'
import { Notification } from 'electron'
import { isLyricFormat, readableLyrics } from '../shared/lyricFiles'
import { join, dirname, extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import fs from 'node:fs'
import { z } from 'zod'
import { acknowledge, checkUpdate, cancelUpdate, clearUpdateCache, scheduleStartupCheck, type UpdateProgress } from './updater'
import { projectUrl, readReminder } from '../shared/update'
import { updateHistory, closeUpdateHistory } from './updateHistory'
import { DeveloperRecorder } from './diagnostics/recordings'
import { createPipewireProbe } from './playback/pipewire'
import { incident } from './diagnostics/localReports'
import { commandSchema, guideImportSchema, queueEditSchema } from './commands'
import { candidate as guideCandidate, firstCandidate, importOutcome, type ImportOutcome } from '../core/quickStart'
import { changedPreferences, settingsSnapshot } from './preferences/settingsSnapshot'
import { pageReset } from '../shared/settingsDefaults'
import { bindSongTheme } from '../shared/playerChoices'
import { recordAutoFailure, resetFoliaAi, cancelFoliaAi, clearFoliaAiKey, loadFoliaUsage, configureFoliaAi, discoverFoliaAiModels, foliaAiStatus as readFoliaAiStatus, requestFoliaAi, FoliaAiError } from './integrations/foliaAi'
import { readablePair, songPair } from '../core/foliaPair'
import { readableSongTheme } from '../core/foliaAiInput'
import type { FoliaAiReply } from '../shared/foliaAi'
import { readStrokes } from './playback/strokeFiles'
import { StemSource } from './playback/stemSource'
import { hasNative } from './playback/foliaNative'
import { FoliaScanController } from './playback/foliaScan'
import { editFoliaProject, transferFoliaProject, offlineLyrics } from './integrations/foliaProject'
import { foliaAiJson, generateFoliaDraft, saveSegments } from './integrations/foliaAiGeneration'
import { PlaybackTools } from './playback/playbackTools'
import { empty, active, type Command, type Clock, type State } from '../shared/model'
import type { Local, LxPlayback } from '../shared/model'
import { fitWindow, mainBounds } from '../core/layout'
import { miniPlacement, miniWheelVolume } from '../core/mini'
import { stepVolume } from '../core/volume'
import { interfaceLanguage, playbackSurface } from '../shared/windowOptions'
import { miniInteraction, syncMiniWindow, windowPin } from './windows/preferenceEffects'
import { dockItems, nativeWayland, shortcutPortal } from './windows/desktopCapabilities'
import { registerSystemMedia, systemMediaStartup } from './integrations/systemMediaControls'
import { Failures } from '../core/failures'
import { readTags, editTags, displayLyrics, lyricText, lyricGraphic, placeCurrentLyric } from './work'
import { outputPreference } from '../shared/output'
import { validV4aExport, exportV4a } from '../shared/v4aExport'
import { saveV4aFolder } from './preferences/v4aFolder'
import { endpoints } from '../services/endpoints'
import { Output } from '../services/media/wasapi'
import { parseReadings } from '../core/japanese'
import { localHlsInfo } from '../services/media/localHlsInfo'
import { releaseStreams } from '../services/media/hls'
import { windowTheme } from './windows/windowTheme'
import { sceneSource } from '../shared/sceneSource'
import { cacheLocation } from './preferences/cacheLocation'
import { ddcService } from './preferences/ddcLibrary'
import { analysisRecords, coverFiles, inspectMedia, libraryCopies } from './preferences/storage'
import { storageLabels, streamLimit, type CleanupResult, type StorageReport } from '../shared/storage'
import { syncThemeLibrary } from './integrations/syncThemeLibrary'
import { transferPreferences } from './preferences/transferPreferences'
import { displayChanges, exportDisplay, readDisplay } from './preferences/displayTransfer'
import { proxy, trimCache, cacheUsage } from './system'
import { backgroundCommands } from './windows/commandShortcuts'
import { desktopWindow } from './windows/desktop'
import { FmRecorder } from './playback/fmRecorder'
import { MePlayer } from './playback/mePlayer'
import { deskHeight, deskTools, restoreDesk } from '../core/desktop'
import { dock } from './windows/miniDock'
import { miniBorder } from './windows/miniBorder'
import { displayPartition, playbackRendererOptions, playerUI } from './windows/displaySession'
import { desktopDefaults, zoomPatch } from '../shared/desktop'
import { mainClickThrough } from './windows/mainClickThrough'
import { DesktopSettings } from './windows/desktopSettings'
import { needsClientFrame } from './windows/mainCorners'
import { resizeBacking } from './windows/resizeBacking'
import { IslandMemory } from './windows/islandMemory'
import { musicIsland } from './windows/island'
import { backgroundTest, present, testWindowOptions } from './windows/testWindow'
import { videoPip } from './windows/videoPip'
import { attachHintRegions } from './windows/hintRegions'
import { playerSwitch } from './playback/playerSwitch'
import { watchMainWindow } from './windows/mainRecovery'
import { followPlayerDesktop, playerDesktop, recallPlayer } from './windows/virtualDesktop'
import { currentForeground } from './windows/islandTaskbar'
import { setFloatingPin } from './windows/floatingLayers'
import { desktopPaused } from './windows/windowRecovery'
import { trayPanel } from './windows/trayPanel'
import { systemTrayMenu } from './windows/systemTrayMenu'
import { taskbarPlayback } from './windows/taskbarPlayback'
import type { TrayAction, TrayView } from '../shared/tray'
let switching: ReturnType<typeof playerSwitch> | undefined
let mainRecovery: ReturnType<typeof watchMainWindow> | undefined
let trayMenu: ReturnType<typeof trayPanel> | undefined
import { miniActions } from '../shared/miniActions'
import { creditAt, creditLabels, type VisitCredit } from '../shared/trackCredits'
import { sheets, sheetImage } from '../services/catalogue/sheets'
let desktopDock: ReturnType<typeof desktopWindow> | undefined
let miniDock: ReturnType<typeof dock> | undefined
import { recycle } from './library/recycle'
import { fingerprint, relocationCandidates } from '../services/library/fileMatch'
import { audit } from './audit'
import { sections, startPreferences } from '../core/behavior'
import { playbackEnvironment } from './playback/playbackEnvironment'
import { entries, chooseQueue, isSingleRepeat } from '../core/queue'
import { repeatFadeOffset } from '../core/repeatFade'
import { QueueSender, trackChanged, publishTrack } from '../core/queueTransfer'
import { QueueEdits, type QueueSnapshot } from '../core/queueEdits'
import { Library, publicInfo } from './library/library'
import { Favorites } from './library/favorites'
import { importCopies } from './library/importCopies'
import { PlaylistSync } from './library/playlistSync'
import { setLocalDisplay } from './library/localDisplay'
import { exchangePlaylist } from './library/playlistFile'
import { EntityArtwork } from './library/entityArtwork'
import { validAlbumId } from '../shared/album'
import { favoriteIds, songIds, trackKey } from '../core/favorites'
import { update } from './preferences/preferences'
import { configureLx, restoreLx } from './integrations/lx'
import { NotAvailable } from '../services/media/mediaPolicy'
import { mediaLyrics, resolveLyrics } from '../services/lyrics/songLyrics'
import { available as captionsAvailable } from '../services/lyrics/captionEngine'
import type { DeveloperInfo } from '../shared/model'
import { readLyrics, songFileExtensions } from '../services/lyrics/localLyrics'
import { AudioCache } from './playback/mediaBuffer'
import { NextSource } from './playback/nextSource'
import { scan, setupProtocol, convert, playbackStream } from './playback/media'
import {
  alternativeBatches,
  alternatives,
  deliveredSource,
  qualityLabel,
  lyrics,
  search,
  catalogueIssue,
  serviceError,
  mediaIssue
} from '../services/online'
import { tagOptions, clearTagCache, cachedTagFeeds } from '../services/catalogue/recommendationTags'
import { requireSource } from '../services/sources/registry'
import { discover, kinds, artwork } from '../services/catalogue/discover'
import { accountComments } from './integrations/accountComments'
import { kgCommentTarget, canComment, commentSource, commentTerm, type CommentEntry } from '../shared/comments'
import { createHash } from 'node:crypto'
import { entityKey, type Entity } from '../shared/model'
import { chartPreviewRows, chartRanks, leaderRank, type ChartPreview } from '../shared/chartLeaders'
import { installedSources, sourceManifest } from '../shared/sources'
import { canQueueDirectorySong } from './playback/directoryPlay'
import { MemoryRecords } from './preferences/memoryRecords'
import { sourceName as memorySourceName } from '../shared/catalogue'
import { SourceAccounts } from './integrations/sourceAccounts'
import { KugouMemberError, memberRestrictionMessage } from '../shared/sourceAccounts'
import { SourceSessions } from './integrations/sourceSessions'
import { listener, onListenerChange } from '../services/integrations/sourceAccount'
import { platformWindow } from './integrations/platformWindow'
import { clearWebsiteChannels, websiteChannel } from './integrations/yinyuetaiWindow'
import { channelUrl } from '../shared/yinyuetai'
import { sourceAdapter } from '../services/sources/registry'
import { entityPage } from '../services/catalogue/otherCatalogue'
import { detailPlays } from '../shared/playCount'
import { validPlaylistId, type PlaylistInfo } from '../shared/playlist'
import { validUserId } from '../shared/user'
import { userInfo } from '../services/catalogue/userInfo'
import { programInput, programLink, validRadioId } from '../shared/radio'
import { radioInfo } from '../services/catalogue/radioInfo'
import { artistInfo } from '../services/catalogue/artistInfo'
import { favoritePlaylistTag, isMusicHall, localVideoFeed } from '../shared/recommendations'
import { linkedVideo } from '../services/media/mvDetails'
import { lookup as searchLookup, lookupSchema } from '../services/search/lookup'
import { isLookup } from '../shared/lookup'
import { missedPages, restoredPage } from '../core/appendPage'
import { validArtistId } from '../shared/artist'
import { playlistInfo } from '../services/catalogue/playlistInfo'
import { analyzeChorus } from './playback/chorusAnalysis'
import { MixInstaller } from './playback/mixInstaller'
import { StageProbe } from './playback/stageProbe'
import { MovieExport } from './playback/movieExport'
import { movieTrack, movieAudioFormats } from './playback/movieAudio'
import { backgroundVideo, videoFormats } from './playback/backgroundVideo'
import { AutoMix } from './playback/autoMix'
import { SectionTimeline } from './playback/sectionTimeline'
import { sourcePage } from '../services/providers'
import { previewPage } from '../services/catalogue/songFields'
import { QueryCache, SharedPages } from './preferences/queryCache'
type PageResult = Awaited<ReturnType<typeof discover>>
const summaryCache = new QueryCache<PlaylistInfo>(96, 4 * 1024 * 1024)
let summaryTask: { key: string; control: AbortController } | undefined
const browseCache = new QueryCache<PageResult>(30, 12 * 1024 * 1024)
const pages = new SharedPages<PageResult>()
const playlistSync = new PlaylistSync((origin, page, signal) =>
  discover('playlistId', origin.id, page, signal, origin.source), ask)
let catalogueEpoch = 0
function invalidateRequests() {
  playlistSync.cancel()
  catalogueEpoch++
  pages.clear()
  summaryTask?.control.abort()
}
const unsubscribeSession = onListenerChange(() => {
  invalidateRequests()
  browseCache.clear()
  summaryCache.clear()
})
app.once('will-quit', unsubscribeSession)
const memoryRecords = new MemoryRecords(browseCache,summaryCache)
async function browse(
  kind: Parameters<typeof discover>[0],
  term: string,
  page: number,
  signal: AbortSignal,
  source = 'NC',
  force = false,
  category = '',
  preview?: (songs: Local[], page: Awaited<ReturnType<typeof discover>>) => void
) {
  signal.throwIfAborted()
  // Use the current local favorites only for an explicit source-specific
  // request. This result must not outlive edits in the public page cache.
  if (kind === 'mvTop' && localVideoFeed(term)) {
    const feed = sourceAdapter(source)?.favoriteVideos
    if (!feed) throw Error('catalog-restricted')
    function* saved() {
      for (const id of favoriteIds(s)) {
        const track = lib.data[id]
        if (track?.source === source && track.video) yield track
      }
    }
    const playlists = term === favoritePlaylistTag
      ? s.favorites.filter(t => t.source === source && t.kind === 'playlist').map(t => t.id)
      : undefined
    return feed(saved(), page, signal, playlists).catch((e) => {
      throw Error('catalog-' + catalogueIssue(source, e, signal.aborted))
    })
  }
  const key = JSON.stringify([source, kind, term, page, category])
  const epoch = catalogueEpoch
  if (force) {
    browseCache.delete(key)
    pages.cancel(key)
  }
  const hit = browseCache.get(key)
  const ttl = source === 'XM' && (kind === 'xmFm' || term.startsWith('fm_')) ? 30000 : 120000
  if (hit && Date.now() - hit.time < ttl) return hit.value
  const read = async (request = signal) => {
    if (source === 'YY' && kind === 'recommended' && channelUrl(term)) {
      const feed = sourceAdapter(source)?.websitePlaylists
      if (!feed) throw Error('source')
      const ids = await websiteChannel(term, request, force && page === 1)
      return feed(page, request, ids)
    }
    return discover(kind, term, page, request, source, force, category)
  }
  const value = await (preview ? previewPage(signal, () => read(), (songs, page) => {
    if (epoch === catalogueEpoch) preview(songs, page)
  }) :
    pages.read(key, signal, read)).catch((e) => {
    throw Error('catalog-' + catalogueIssue(source, e, signal.aborted))
  })
  signal.throwIfAborted()
  if (epoch !== catalogueEpoch) throw Error('catalog-cancelled')
  if (source === 'KW' && kind === 'artistId' && page === 1) {
    // A new ranking supersedes cached pages of the previous visit.
    const prefix = JSON.stringify([source, kind, term]).slice(0, -1) + ','
    for (const stored of browseCache.keys()) if (stored.startsWith(prefix)) browseCache.delete(stored)
  }
  if (
    !signal.aborted &&
    // RSS owns one snapshot for both orders and all pages. Per-page TTLs
    // could mix generations or retain an incomplete stats response.
    !(source === 'XM' && value.xm?.feedCount != null) &&
    !value.failed?.length &&
    !value.ncGap &&
    (value.items.length ||
      value.songs.length ||
      value.bili?.chart?.length ||
      value.kg?.excerpt?.length ||
      value.notes?.length ||
      value.photos?.length ||
      (kind === 'comments' && value.total !== undefined))
  ) {
    browseCache.set(key, { time: Date.now(), value })
  }
  return value
}
// A menu and a dialog can request the same page, including the next page
// when a reopened dialog fills a batch. The term includes order and cursor.
function commentPage(source: string, term: string, page: number) {
  return browse('comments', term, page, AbortSignal.timeout(6500), source)
}
import { picture, scenes, type Scene } from '../shared/appearance'
import { sound, resetTrackEffects } from '../shared/effects'
import { Downloads } from './downloads/downloads'
import { DownloadProgress } from './downloads/progress'
import { costs } from './diagnostics/performance'
import { loadThemeFolders, loadTheme, saveTheme } from './preferences/themes'
import { deleteArchivedTheme } from './preferences/deleteTheme'
import {HomeLibrary} from './library/homeLibrary'
import {expireEpisodes} from '../services/library/episodeRetention'
import { podcastFailure, Podcasts } from '../services/catalogue/podcast'
import { adapterReader, gpuStartup } from './preferences/graphics'
import { defaultProfile } from './preferences/profile'
import catalog from '../shared/catalog.json'
import { StyleDirector } from './playback/styleDirector'
import { estimateTempo } from '../shared/foliaDirector'

const root = app.isPackaged ? join(process.resourcesPath, 'assets') : join(app.getAppPath(), 'resources')
const appTitle = 'LightMusic'
app.setName(appTitle)
// Use the same identity as install-desktop.sh for desktop portal permissions.
if (process.platform === 'linux') app.setDesktopName('org.lightmusic.desktop.electron.desktop')
if (nativeWayland(process.platform, app.commandLine.getSwitchValue('ozone-platform'), process.env)) {
  const features = shortcutPortal(app.commandLine.getSwitchValue('enable-features'), app.commandLine.getSwitchValue('disable-features'))
  if (features) app.commandLine.appendSwitch('enable-features', features)
}
if (app.isPackaged) {
  process.title = appTitle
  if (process.platform === 'win32') app.setAppUserModelId('org.lightmusic.desktop.electron')
}
const icon = nativeImage.createFromPath(join(root, 'logo.png'))
const dir = dirname(fileURLToPath(import.meta.url))
const debugSnapshot = !app.isPackaged && process.env.LIGHTMUSIC_DEBUG_RENDERER === '1'
const portable = join(dirname(process.execPath), 'LightMusic Data')
let profile = defaultProfile(app.getPath('appData'))
if (
  process.platform === 'win32' &&
  app.isPackaged &&
  fs.existsSync(join(dirname(process.execPath), 'portable.flag'))
) {
  try {
    fs.mkdirSync(portable, { recursive: true })
    fs.accessSync(portable, fs.constants.W_OK)
    profile = portable
  } catch {
    /* fall back to AppData */
  }
}
if (process.env.LIGHTMUSIC_PROFILE) profile = process.env.LIGHTMUSIC_PROFILE
const renderGpu = gpuStartup(profile,app.commandLine)
const graphicsAdapter = adapterReader(() => app.getGPUInfo('complete'))
app.on('child-process-gone', (_event, details) => {
  if (details.type === 'GPU') graphicsAdapter.invalidate()
})
const mediaStartup = systemMediaStartup(profile, app.commandLine)
let nativeMedia: ReturnType<typeof registerSystemMedia> | undefined
const location = cacheLocation(profile)
const cache = location.info().active
const podcasts = new Podcasts(profile, () => s.prefs)
const home=new HomeLibrary(profile, () => lib.save())
const audioCache = new AudioCache(cache)
let cleaningStorage = false
function cacheProtection() {
  let key = s.current
  let id = active(s)?.id
  const current = () => {
    if (key !== s.current) {
      key = s.current
      id = active(s)?.id
    }
    return id
  }
  return { current, covers: coverFiles(lib.data), audio: audioCache }
}
function queryCounts() {
  return { browse: browseCache.size, details: summaryCache.size, tags: cachedTagFeeds() }
}
function clearQueries() {
  const counts = queryCounts()
  clearTagCache()
  invalidateRequests()
  summaryCache.clear()
  browseCache.clear()
  clearWebsiteChannels()
  for (const id of installedSources) sourceAdapter(id)?.clearCatalogue?.()
  return counts.browse + counts.details + counts.tags
}
app.setPath('userData', profile)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'light',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  }
])
const dev = !app.isPackaged && process.env.ELECTRON_RENDERER_URL
const base = dev ? new URL(dev).href : pathToFileURL(join(dir, '../renderer/index.html')).href
type Role = 'main' | 'mini' | 'desktop'
const windows = new Map<Role, BrowserWindow>()
const downloadProgress = new DownloadProgress((batch) => {
  const main = windows.get('main')
  if (!exiting && main && !main.isDestroyed() && !main.webContents.isDestroyed())
    main.webContents.send('download-progress', batch)
})
let floatingVideo: ReturnType<typeof videoPip> | undefined
const taskbarSync = new Set<() => void>()
let islandMemory: IslandMemory
let island: ReturnType<typeof musicIsland> | undefined
const fmRecorder = new FmRecorder(status => {
  if (!exiting) {
    s.fmRecording = status
    refresh()
  }
})
const recorder = new DeveloperRecorder(profile, app, () => windows.get('main')?.webContents)
// A monitor observes a fatal exception without handling it or changing exit semantics.
process.on('uncaughtExceptionMonitor', (_error, origin) => incident(profile, 'main', origin))
app.on('render-process-gone', (_event, _web, details) => {
  if (incident(profile, 'renderer', details.reason, details.exitCode)) recorder.refreshIncidents(profile)
})
app.on('child-process-gone', (_event, details) => {
  if (incident(profile, details.type==='GPU'?'gpu':'utility', details.reason, details.exitCode))
    recorder.refreshIncidents(profile)
})
let exiting = false,
  tray: Tray | undefined,
  lib: Library,
  favorites: Favorites,
  localLibrary: LocalLibrary,
  s: State = empty(),
  downloads: Downloads
async function addHomeRecording(path: string, entry: { title: string; artist: string; album: string },
  serverSong?: import('../shared/connections').ImportedSong) {
  const [item] = await scan([path], { ...s.prefs, minimum: 0, recursive: false }, cache)
  const list = s.lists.find((l) => l.id === 'local')
  if (!item || !list || !(item.duration > 0)) throw Error('badData')
  item.title = entry.title || item.title
  item.artist = entry.artist || item.artist
  item.album = entry.album || item.album
  if (serverSong) {
    const previous = lib.data[item.id]
    item.lyric ||= previous?.lyric || serverSong.lyric
    item.translation ||= previous?.translation || (item.lyric === serverSong.lyric ? serverSong.translation : undefined)
    item.remote = { ...item.remote, navidrome: true }
  }
  lib.add([item])
  list.ids = appendUnique(list.ids, [item.id])
}
const desktopSettings = new DesktopSettings({
  state: () => s,
  main: () => windows.get('main'),
  tray: () => !!tray && !tray.isDestroyed(),
  notify: () => {
    if (exiting) return
    const main = windows.get('main')
    if (main && !main.isDestroyed() && queueSenders.has(main)) main.webContents.send('state', stateFor(main))
    trayMenu?.refresh()
    if (s.windowing?.wallpaper === 'error') trayActions()
    lib.later()
  },
  url: base + '#wallpaper',
  preload: join(dir, '../preload/wallpaper.cjs')
})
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
  async song => {
    lib.add([song])
    await command({ type: 'play', ids: [song.id], index: 0 })
  },
  id => art.get(id)
)
function syncThrottling() {
  const main = windows.get('main')?.webContents
  const throttle = s.prefs.backgroundThrottling && !floatingVideo?.active() && !connections.keepMotion && !((s.mini || island) && s.playing)
  if (!exiting && main && !main.isDestroyed() && main.getBackgroundThrottling() !== throttle)
    main.setBackgroundThrottling(throttle)
}
let activeLookup: { id: number; task: AbortController } | undefined
let chartPreview: { key: string; task: AbortController } | undefined
let query: AbortController | undefined,
  catalogueQuery: AbortController | undefined,
  creditQuery: AbortController | undefined,
  videoQuery: AbortController | undefined
function useTemporaryLyrics(data: Parameters<typeof displayLyrics>[2]) {
  lyricRequest?.abort()
  manualLyricSession = s.session
  s.lyricLookup = s.lyricProvider = undefined
  displayLyrics(s, refresh, data)
}
const tools = new PlaybackTools(
  () => s,
  refresh,
  () => lib.later(),
  useTemporaryLyrics,
  ()=>lib.data,
  profile,
  () => { if (!exiting) app.quit() }
)
const queueEdits = new QueueEdits()
const order = queueEdits.order
const environment = playbackEnvironment(powerSaveBlocker, () => s, toggle, refresh)
const failures = new Failures()
let coverUpdate: NodeJS.Timeout | undefined
const directoryArt = new EntityArtwork(() => s.favorites, findFavoriteCover, () => {
  if (exiting || coverUpdate) return
  coverUpdate = setTimeout(() => {
    coverUpdate = undefined
    if (exiting) return
    lib.later()
    broadcast('state', s)
  }, 160)
})
const { entities, art } = directoryArt
// Avatars share the restricted artwork protocol. Bound the transient cache
// independently so browsing a long thread never evicts a saved album cover.
const galleryArt = new Map<string, string>()
function galleryPages(photos?: import('../shared/model').GalleryPhoto[]) {
  return photos?.map(({ title, src }) => {
    const key = 'gallery-' + createHash('sha256').update(src).digest('hex')
    galleryArt.delete(key)
    if (galleryArt.size >= 2048) galleryArt.delete(galleryArt.keys().next().value!)
    galleryArt.set(key, src)
    return { title, src: 'light://art/' + key }
  })
}
const avatars = new Map<string, { src: string; original?: string }>()
const commentAuthors = new Map<string, Entity>()
function profileAvatar(src?: string, original?: string) {
  if (!src) return
  const key = 'avatar-' + createHash('sha256').update(JSON.stringify([src, original])).digest('hex')
  avatars.delete(key)
  if (avatars.size >= 1024) avatars.delete(avatars.keys().next().value!)
  avatars.set(key, { src, original })
  return 'light://art/' + key
}
function prepareAvatars(rows: CommentEntry[], source: string): CommentEntry[] {
  return rows.map((row) => {
    if (row.author && row.userId && validUserId(source, row.userId)) {
      const user: Entity = {
        kind: 'user',
        source,
        id: row.userId,
        name: row.author,
        by: '',
        image: row.avatarOriginal || row.avatar
      }
      const key = entityKey(user)
      commentAuthors.delete(key)
      if (commentAuthors.size >= 1024) commentAuthors.delete(commentAuthors.keys().next().value!)
      commentAuthors.set(key, user)
    }
    const avatar = profileAvatar(row.avatar, row.avatarOriginal)
    const mine = !!row.userId && listener(source)?.user.id === row.userId
    return { ...row, ...(mine ? { mine } : {}), avatar, avatarOriginal: undefined, replies: prepareAvatars(row.replies, source) }
  })
}
function recentSummary(key: string) {
  const hit = summaryCache.get(key)
  return hit && Date.now() - hit.time < 120000 ? hit.value : undefined
}
function cacheSummary(value: PlaylistInfo) {
  const key = entityKey(value.item)
  summaryCache.set(key, { time: Date.now(), value })
}
// Browse and detail responses are cached independently. Project the current
// count onto copies so a fallback never becomes a provider-supplied value.
function catalogueCard(raw: Entity) {
  const key = entityKey(raw)
  const summary = recentSummary(key)
  const plays = detailPlays(raw, summary?.plays ?? summary?.item.plays, raw.plays ?? entities.get(key)?.plays)
  const item = raw.kind === 'album'
    ? { ...raw, plays, by: albumByline(raw.by), published: releaseDate(raw.published) }
    : plays === raw.plays ? raw : { ...raw, plays }
  return cover(item)
}
function catalogueSummary(value: PlaylistInfo, previous?: Entity): PlaylistInfo {
  const item = { ...value.item }
  if (previous) {
    item.by ||= previous.by
    item.image ||= previous.image
  }
  if (item.kind === 'album') item.by = albumByline(item.by)
  item.plays = detailPlays(item, value.plays ?? item.plays, previous?.plays)
  const summary = { ...value, item: cover(item), plays: item.plays }
  const owner = value.publicOwner
  if (owner) summary.publicOwner = { ...owner, avatar: profileAvatar(owner.avatar) }
  return summary
}
function cover(item: Entity) {
  return directoryArt.register(item)
}
async function findFavoriteCover(item: Entity, signal: AbortSignal) {
  const { source = 'NC', id, kind } = item
  if (exiting || !sourceManifest(source) || typeof id !== 'string') return
  switch (kind) {
    case 'playlist':
      if (validPlaylistId(source, id)) return (await playlistInfo(source, id, signal)).item
      break
    case 'artist':
      if (source !== 'DB' && validArtistId(source, id)) return (await artistInfo(source, id, signal)).item
      break
    case 'radio':
      if (source !== 'DB' && validRadioId(source, id)) return (await radioInfo(source, id, signal)).item
      break
    case 'user':
      if (validUserId(source, id)) return (await userInfo(source, id, signal, item)).item
      break
    case 'album':
      if (validAlbumId(source, id) && sourceManifest(source)?.browse.includes('albumId'))
        return (await browse('albumId', id, 1, signal, source)).album?.item
      break
    case 'rank':
      if (/^[\w-]{1,120}$/.test(id) && sourceManifest(source)?.browse.includes('rank')) {
        const data = await browse('rank', '', 1, signal, source)
        return data.items.find(row => entityKey(row) === entityKey(item))
      }
  }
}
function registerCover(t: import('../shared/model').Local) {
  const url = artwork(t.remote?.albumThumbUrl, t.video) || (t.video && artwork(t.remote?.coverImgUrl, true))
  if (!url) return
  art.set(t.id, url)
  t.cover = 'light://art/' + t.id
}
function registeredCover(id: string) {
  const found = directoryArt.registered(id)
  if (found) return found
  const track = Object.hasOwn(lib.data, id) && lib.data[id]
  if (!track || track.cover !== 'light://art/' + id) return
  registerCover(track)
  return art.get(id)
}
// Upgrade pre-existing libraries in small batches, without replacing edited tags.
async function restoreAudioMetadata(songs: Local[]) {
  const cached = new Set(await fs.promises.readdir(cache))
  const missingCover = (t: Local) =>
    !!t.path &&
    /\.m4a$/i.test(t.path) &&
    ((!t.coverChecked && !t.cover) ||
      (t.cover?.startsWith('light://cover/') && !cached.has(t.cover.slice('light://cover/'.length))))
  const pending = songs.filter(
    (t): t is Local & { path: string } =>
      !!t.path &&
      !t.remote &&
      !t.video &&
      !t.missing &&
      (needsContainerCheck(t) ||
        missingCover(t) ||
        (!t.qualityChecked && (!t.bitrate || (/\.m4a$/i.test(t.path) && t.lossless === undefined))))
  )
  const pathKey = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path)
  for (let start = 0; start < pending.length && !exiting; start += 64) {
    const batch = pending.slice(start, start + 64).filter((t) => lib.data[t.id] === t)
    if (!batch.length) continue
    // Invalidate stale image URLs before restoring them under the same content hash.
    const stale = batch.filter((t) => t.cover && missingCover(t))
    if (stale.length) {
      for (const t of stale) {
        delete t.cover
        delete t.coverChecked
        if (s.tracks[t.id]) delete s.tracks[t.id].cover
        trackChanged(s, t.id)
      }
      broadcast('state', s)
    }
    const tracks = await scan(
      batch.map((t) => t.path),
      { ...s.prefs, recursive: false, minimum: 0 },
      cache
    )
    const scanned = new Map(tracks.map((t) => [pathKey(t.path!), t]))
    if (exiting) return
    let changed = false
    for (const t of batch) {
      const found = scanned.get(pathKey(t.path))
      if (!found || lib.data[t.id] !== t) continue
      if (found.qualityChecked) {
        restoreContainer(t, found)
        t.qualityChecked = true
        t.bitrate = found.bitrate
        t.lossless = found.lossless
        t.bitDepth = found.bitDepth
        t.sampleRate = found.sampleRate
        t.channels = found.channels
        if (!t.duration) t.duration = found.duration
      }
      if (found.coverChecked) t.coverChecked = true
      if (!t.cover && found.cover) t.cover = found.cover
      if (s.tracks[t.id]) publishTrack(s, publicInfo(t))
      changed = true
    }
    if (changed) refresh()
    else if (tracks.length) lib.later()
  }
}
function restoreCovers(songs = Object.values(lib.data)) {
  void restoreAudioMetadata(songs).catch((e) => console.warn('Audio metadata scan failed', e))
  for (const item of s.favorites) cover(item)
  for (const t of songs) {
    if (!t.remote) continue
    registerCover(t)
    if (s.tracks[t.id]) s.tracks[t.id].cover = t.cover
    trackChanged(s, t.id)
  }
}
function putSongs(tracks: import('../shared/model').Local[]) {
  for (const t of tracks) {
    if (t.source === 'NC' && t.remote && !t.remote.albumThumbUrl) {
      t.remote.albumThumbUrl = lib.data[t.id]?.remote?.albumThumbUrl || ''
    }
    registerCover(t)
  }
  lib.add(tracks)
}
const queueSenders = new WeakMap<BrowserWindow,QueueSender>()
let performanceSequence = 0
function stateFor(w:BrowserWindow) {
  let sender=queueSenders.get(w)
  if(!sender){sender=new QueueSender();queueSenders.set(w,sender)}
  const end = costs?.start('state.encode')
  const packet = sender.send(s)
  end?.()
  if (costs) {
    costs.gauge('queue', s.queue.length)
    costs.gauge('lists.ids', s.lists.reduce((n, l) => n + l.ids.length, 0))
    costs.gauge('jobs.active', s.jobs.filter(job => job.state === '下载中').length)
    costs.gauge('cache.pages', browseCache.size)
    costs.gauge('cache.details', summaryCache.size)
    costs.gauge('cache.estimated', browseCache.estimatedBytes + summaryCache.estimatedBytes)
    costs.gauge('cache.art', art.size)
    costs.gauge('cache.entities', entities.size)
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
  desktopSettings.broadcast(channel, value)
  island?.broadcast(channel, value)
  // Initial state is a pull from the renderer. Earlier broadcasts have no
  // consumer yet and would encode the full catalog again on queue-resync.
  for (const [role, w] of windows)
    if (!w.isDestroyed() && (channel !== 'state' || value !== s || queueSenders.has(w)) &&
        (!aux || role !== 'main') && (role === 'main' || w.isVisible()))
      w.webContents.send(channel, channel==='state' && value===s ? stateFor(w) : role === 'mini' && channel === 'clock'
        ? { ...(value as Clock), bins: [], peak: 0 }
        : value)
}
function sharedOutput() {
  return s.prefs.output === 'browser' || !!s.outputFallback
}
function pauseLostOutput() {
  if (s.playing && s.prefs.pauseOnDisconnect) {
    s.playing = false
    s.stopping = false
    cancelSkip()
    lookup?.abort()
    upgradeTask?.abort()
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
let mePlayer: MePlayer | undefined
function closeMePlayer() {
  mePlayer?.close()
  mePlayer = undefined
  s.mePlayback = undefined
}
const mixInstaller = new MixInstaller(profile, (status) => {
  s.mixInstall = status
  if (status?.state !== 'downloading') void refreshMixFiles()
  if (status?.state === 'done') {
    autoMix.invalidate()
    syncAutoMix()
  }
  if (!exiting) broadcast('state', s)
}, fetch, hasNative())
const stemSource = new StemSource(root, cache, () => mixInstaller.dir)
const styleDirector = new StyleDirector()
const foliaScan = new FoliaScanController(root, cache, () => mixInstaller.dir, () => {
  const scan = s.foliaScan
  if (scan?.session === s.session && scan.data?.beatTimes.length && s.prefs.foliaDisplay.director?.strategy === 'bpm')
    styleDirector.measured(s.prefs, s.session, estimateTempo(scan.data.beatTimes))
  if (!exiting) broadcast('state', s)
}, {
  key: track => s.lxPlayback?.used ? '' : audioCache.key(track, playbackPrefs(playbackLevel), true),
  read: (key, signal) => audioCache.mixInput(key, signal)
})
const autoMix = new AutoMix(
  root, cache, () => mixInstaller.dir, audioCache, () => broadcast('state', s),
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
  const local = replacement ?? lib.data[active(s)?.id ?? '']
  if (!exiting && (!stemSource.active(s, local) || s.prefs.foliaAnalysis !== true)) foliaScan.sync(s, local)
  if (!exiting) mixInstaller.ensureNeural(s.prefs, s.mixFiles)
  const fade = s.prefs.transition === 'crossfade' && isSingleRepeat(s)
  if (!exiting && (fade || autoMix.preparingFade || s.repeatFade || s.prefs.transition === 'automix' || s.autoMix || s.mixDevices)) {
    const current = replacement ?? lib.data[active(s)?.id ?? '']
    autoMix.sync(s, current, isSingleRepeat(s) ? current : lib.data[s.next ?? ''], playbackPrefs(playbackLevel))
  }
}
const sectionTimeline = new SectionTimeline({
  key: (track) => track.path || (s.lxPlayback?.used ? '' : audioCache.key(track, playbackPrefs(playbackLevel))),
  async read(track, key, duration, signal) {
    const input = track.path ? { path: track.path } : await audioCache.completeFile(key, signal)
    if (input && !signal.aborted) return analyzeChorus(root, cache, input, duration, signal)
  }
})
const backgroundKeys = backgroundCommands(id=>{
  if(exiting||!s.prefs.shortcutsOn||!s.prefs.commandKeys[id]?.global)return
  const main=windows.get('main')
  if(!main||main.isDestroyed())return
  if(!['toggle','play','pause','stop','previous','next','rewind','forward','mute','volumeUp','volumeDown','like','jot','desktop','mini','island','mark','repeatLine','clearLoop','loop','repeat','sequence','repeatOne','shuffle'].includes(id))bring()
  syncBackgroundKeys()
  main.webContents.send('command-shortcut',id)
})
function syncBackgroundKeys(){
  if(exiting||!app.isReady())return
  const failed=backgroundKeys.sync(s.prefs)
  const received=backgroundKeys.received
  if((s.shortcutFailures||[]).join()!==failed.join()||(s.shortcutReceived||[]).join()!==received.join()){
    s.shortcutFailures=failed
    s.shortcutReceived=received
    broadcast('state',s)
  }
}
const reportUpdate: UpdateProgress = (message, kind, manual, detail) => {
  s.updateMessage = message
  s.updateFeedback = { id: (s.updateFeedback?.id ?? 0) + 1, kind, manual, time: Date.now(), ...detail }
  // Download progress is transient. It must not schedule library writes or resync audio.
  if (!exiting) broadcast('state', s)
}
let startupUpdateTimer: NodeJS.Timeout | undefined
let reminderTimer: NodeJS.Timeout | undefined
function scheduleUpdateReminder() {
  clearTimeout(reminderTimer)
  const reminder = readReminder(s.prefs.updateReminder)
  if (!reminder?.until || !app.isPackaged) return
  const { until, version } = reminder
  const delay = Math.max(0, until - Date.now())
  reminderTimer = setTimeout(() => {
    if (exiting) return
    if (Date.now() < until) return scheduleUpdateReminder()
    const main = windows.get('main')
    if (!main || main.isDestroyed()) return
    if (!main.isVisible() || main.isMinimized() ||
      s.updateFeedback?.kind === 'loading' || s.updateFeedback?.kind === 'prompt') {
      reminderTimer = setTimeout(scheduleUpdateReminder, 30000)
      reminderTimer.unref()
      return
    }
    s.prefs.updateReminder = ''
    lib.later()
    if (s.prefs.autoCheckUpdates && !process.env.LIGHTMUSIC_PROFILE) void runUpdate(main, true)
    else reportUpdate(
      (s.prefs.language === 'en' ? 'Update reminder · LightMusic ' : '更新提醒 · LightMusic ') + version,
      'info', true, { reminder: true }
    )
  }, Math.min(delay, 2147483647))
  reminderTimer.unref()
}
function runUpdate(main: BrowserWindow, automatic = false) {
  // An earlier manual check or a due reminder already covers the startup check.
  clearTimeout(startupUpdateTimer)
  return checkUpdate(
    main, root, profile, s.prefs.language === 'en', reportUpdate,
    {
      channel: s.prefs.updateChannel,
      get reminder() { return s.prefs.updateReminder },
      remember(value) {
        s.prefs.updateReminder = value
        lib.later()
        scheduleUpdateReminder()
      }
    },
    automatic ? { download: s.prefs.autoDownloadUpdates } : undefined
  )
}
let timerBlocksNext = false
function refresh() {
  costs?.count('refresh')
  if (process.platform === 'darwin' && app.isReady() && !exiting) refreshDock()
  syncBackgroundKeys()
  environment.sync()
  if (!exiting) {
    const recording = replacement ?? lib.data[active(s)?.id ?? '']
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
  if (mePlayer && mePlayer.token !== s.session) closeMePlayer()
  mePlayer?.sync(s)
  if (!s.playing || sharedOutput()) {
    sink.stop()
    s.outputInfo = ''
  }
  const desk = windows.get('desktop')
  if (desk && s.desktop && !desktopPaused() && !desk.isDestroyed()) {
    if (s.prefs.hideDeskVideo && active(s)?.video) desk.hide()
    else if (!desk.isVisible()) present(desk, 'inactive')
  }
  trayMenu?.refresh()
  if (!exiting) for (const sync of taskbarSync) sync()
  timerBlocksNext = tools.sleep.blocked
  const next = timerBlocksNext ? undefined : order.peek(s.queue, s.current, s.prefs.mode, 1, true)
  s.nextKey = next
  s.next = s.queue.find((x) => x.key === next)?.id
  if (nextSource && !nextSource.matches(s, lib.data[s.next ?? ''])) {
    nextSource.cancel()
    nextSource = undefined
  }
  if (nextQuality && (nextQuality.session !== s.session || nextQuality.key !== next)) nextQuality = undefined
  syncAutoMix()
  broadcast('state', s)
  lib.later('refresh')
}
function fail(msg: string, playbackErrorId?: string) {
  s.playbackErrorId = playbackErrorId
  s.error = msg
  refresh()
}
function miniWorkArea() {
  const player = windows.get('main')
  return player && !player.isDestroyed()
    ? screen.getDisplayMatching(player.isMinimized() ? player.getNormalBounds() : player.getBounds()).workArea
    : screen.getPrimaryDisplay().workArea
}
let miniSurfaceFailed = false
function acceleratedCompositor() {
  return app.isHardwareAccelerationEnabled() && !/disabled|software|unavailable/.test(app.getGPUFeatureStatus().gpu_compositing)
}
function transparentMini() {
  if (process.platform !== 'win32' || s.prefs.miniCompatibility || miniSurfaceFailed) return false
  return acceleratedCompositor()
}
function fit(role: 'main' | 'mini', box = lib.bounds[role]) {
  if (role === 'mini') return miniPlacement(box, screen.getAllDisplays(), miniWorkArea(), s.prefs)
  const areas = screen.getAllDisplays().map(d => d.workArea).filter(a => a.width > 0 && a.height > 0)
  if (!areas.length) return
  const primary = screen.getPrimaryDisplay().workArea
  return fitWindow(box, primary.width > 0 && primary.height > 0 ? primary : areas[0], areas, 690, 490)
}
function systemLanguage() {
  if (s.prefs.languageSystem)
    s.prefs.language = interfaceLanguage(app.getPreferredSystemLanguages())
}
const pointerLock = mainClickThrough(
  () => screen.getCursorScreenPoint(),
  () => !backgroundTest && !exiting && !s.mini && !!tray && !tray.isDestroyed() &&
    !!s.windowing?.tray && !s.windowing.wayland,
  enabled => {
    s.mainClickThrough = enabled
    if (!exiting) {
      broadcast('state', s)
      trayMenu?.refresh()
    }
  }
)
function miniLocked() {
  return miniInteraction(s.prefs, !!tray && !tray.isDestroyed(), process.platform === 'darwin').locked
}
function applyMiniInteraction() {
  const mini = windows.get('mini')
  if (!mini || mini.isDestroyed() || backgroundTest) return
  const state = miniInteraction(s.prefs, !!tray && !tray.isDestroyed(), process.platform === 'darwin')
  syncMiniWindow(mini, state, () => miniDock?.panel(null))
}
let playerPageVisible = false
let alphaMainWindow = false
function material() {
  const w = windows.get('main')
  if (!w) return
  const winBuild = process.platform === 'win32' ? Number(process.getSystemVersion().split('.')[2]) : 0
  const surface = playbackSurface(s.prefs.playerMaterial, playerPageVisible, process.platform, winBuild,
    alphaMainWindow, s.prefs.material)
  const selected = surface.override ?? s.prefs.material
  s.playerSurface = surface.override ?? surface.status
  s.materialActive = false
  try {
    if (process.platform === 'darwin') {
      const enabled = selected === 'acrylic' || selected === 'transparent'
      w.setVibrancy(selected === 'acrylic' ? 'under-window' : null)
      w.setBackgroundColor(enabled ? '#00000000' : '#101927')
      s.materialActive = enabled
      return
    }
    if (process.platform !== 'win32') return
    const kind = selected === 'mica' ? 'mica' : selected === 'acrylic' ? 'acrylic' : 'none'
    if (!alphaMainWindow) w.setBackgroundMaterial(kind)
    s.materialActive = selected === 'transparent' || (!alphaMainWindow && kind !== 'none' && winBuild >= 22621)
    // Keep the alpha fringe transparent even outside the player page.
    w.setBackgroundColor(alphaMainWindow || s.materialActive ? '#00000000' : '#101927')
  } catch {
    s.materialActive = false
    if (surface.override) s.playerSurface = 'unavailable'
  }
}
function show(role: Role, passiveRetry = false) {
  const old = windows.get(role)
  if (old) {
    if (role === 'desktop') {
      if (!desktopPaused() && !(s.prefs.hideDeskVideo && active(s)?.video)) present(old, 'inactive')
      return old
    }
    recallPlayer()
    present(old, 'focus')
    return old
  }
  // Windows can fill the area outside miniDock's animated window region
  // with white until the drawer finishes opening. Let the desktop show through.
  const desk = role === 'desktop',
    main = role === 'main',
    // Win10 can expose an unpainted black strip opposite the moving edge
    // on software-composited frames. Keep the normal page background opaque
    // in CSS and let the compositor retain the previous client underneath.
    softwareFrame = main && needsClientFrame() && !acceleratedCompositor(),
    transparent = desk || softwareFrame || (role === 'mini' && transparentMini()) ||
      (main && s.prefs.playerMaterial === 'transparent' && ['win32', 'darwin'].includes(process.platform)),
    bounds = screen.getPrimaryDisplay().workArea
  const reading = desk ? restoreDesk(bounds, deskHeight(s.prefs)) : undefined
  const initial = mainBounds(s.prefs.windowSize, bounds)
  const placement = desk || (main && !s.prefs.rememberWindow) ? undefined : fit(role)
  const width = reading?.width ?? (main ? initial.width : Math.min(bounds.width, s.prefs.miniWidth)),
    height = reading ? reading.height + deskTools : main ? initial.height : 88
  const w = new BrowserWindow({
    hasShadow: !desk && s.prefs.shadow,
    maximizable: main,
    ...(main && process.platform === 'darwin' ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 14, y: 14 } } : {}),
    frame: false,
    show: false,
    width,
    height,
    icon,
    title: appTitle,
    minWidth: main ? Math.min(690, placement?.width ?? width) : role === 'mini' ? 340 : 1,
    maxWidth: role === 'mini' ? 640 : undefined,
    minHeight: main ? Math.min(490, placement?.height ?? height) : desk ? 1 : height,
    maxHeight: role === 'mini' ? height : undefined,
    transparent,
    backgroundColor: transparent ? '#00000000' : '#101927',
    skipTaskbar: desk,
    alwaysOnTop: windowPin(role, s.prefs),
    ...testWindowOptions,
    ...placement,
    ...(desk || (main && needsClientFrame()) ? { thickFrame: false } : {}),
    webPreferences: {
      partition: main ? undefined : displayPartition,
      ...playbackRendererOptions(main ? s : undefined, app.commandLine),
      preload: join(dir, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      ...playerUI,
      // The hidden mini renderer must be able to acknowledge its first paint
      // even if Chromium has already classified the window as occluded.
      backgroundThrottling: role === 'mini' ? false : !main || s.prefs.backgroundThrottling
    }
  })
  // At fractional DPI the initial native frame can exceed the stored bounds
  // by more than edge rounding. Correct it once before showing or recording it.
  if (main && process.platform === 'win32' && s.prefs.rememberWindow && lib.bounds.main) {
    const saved = fit('main')
    const actual = w.getNormalBounds()
    if (saved && (Math.abs(actual.width - saved.width) > 2 || Math.abs(actual.height - saved.height) > 2))
      w.setBounds(saved)
  }
  windows.set(role, w)
  if (main && process.platform === 'win32') {
    const page = w.webContents
    const release = () => { shortcutCapture.delete(page) }
    w.on('blur',release)
    page.on('did-start-loading',release)
    page.on('render-process-gone',release)
    w.on('system-context-menu',event=>{
      if (shortcutCapture.has(page)) event.preventDefault()
    })
  }
  if (!desk) followPlayerDesktop(w)
  let retryOpaque = false
  attachHintRegions(w)
  if (process.platform === 'win32' && !desk && !backgroundTest) {
    const sync = taskbarPlayback(
      w,
      root,
      () => s,
      () => exiting || (!!tray && (main ? s.prefs.hideTaskbarIcon : s.prefs.miniSkipTaskbar)),
      (type) => void command({ type })
    )
    taskbarSync.add(sync)
    w.once('closed', () => taskbarSync.delete(sync))
  }
  w.webContents.on('did-start-navigation', event => {
    if (event.isMainFrame && !event.isSameDocument) queueSenders.delete(w)
  })
  if (role === 'main') recorder.attach(w.webContents)
  if (main) {
    alphaMainWindow = transparent
    playerPageVisible = false
    w.webContents.ipc.on('player-page', (event, visible: unknown, ...rest: unknown[]) => {
      if (rest.length || typeof visible !== 'boolean' || visible === playerPageVisible ||
          event.sender !== windows.get('main')?.webContents || event.senderFrame !== w.webContents.mainFrame) return
      playerPageVisible = visible
      if (s.prefs.playerMaterial === 'follow') return
      material()
      broadcast('state', s)
    })
    desktopSettings.attach(w, transparent)
    if (process.platform === 'win32') resizeBacking(w, () => !s.materialActive)
    // Audio keeps running with background throttling disabled, so document.hidden
    // alone does not tell the spectrum when to stop rendering.
    const visibility = () => w.webContents.send('main-visible', w.isVisible() && !w.isMinimized())
    w.on('hide', visibility)
    w.on('show', visibility)
    w.on('minimize', visibility)
    w.on('restore', visibility)
    w.webContents.on('did-finish-load', visibility)
  }
  if (role === 'mini') miniBorder(w)
  if (role === 'mini')
    miniDock = dock(
      w,
      () => s.prefs,
      (b, a) => {
        lib.bounds.mini = b
        Object.assign(s.prefs, a)
        refresh()
      },
      {
        transparent,
        fallback: miniWorkArea,
        active: () => !exiting && s.mini && !!switching,
        failed: () => {
          if (exiting || !s.mini || w.isDestroyed()) return
          if (transparent) retryOpaque = miniSurfaceFailed = true
          w.destroy()
        }
      }
    )
  if (role === 'mini') applyMiniInteraction()
  if (main) {
    playerDesktop(() => ({
      player: windows.get(s.mini ? 'mini' : 'main') ?? windows.get('main'),
      skip: !!tray && !tray.isDestroyed() && (s.mini ? s.prefs.miniSkipTaskbar : s.prefs.hideTaskbarIcon)
    }))
    mainRecovery = watchMainWindow(w, {
      normal: () => !exiting && !w.isDestroyed() && !w.isMinimized() &&
        !desktopSettings.isFullscreen(w) && !desktopSettings.isMaximized(w),
      active: () => !exiting && !s.mini,
      interrupt: () => switching?.interrupt(s.mini),
      save: (bounds) => {
        lib.bounds.main = bounds
        lib.later('bounds')
      }
    })
    const displayMaximized = (maximized: boolean) => {
      s.maximized = maximized
      if (!exiting && !w.isDestroyed() && queueSenders.has(w)) w.webContents.send('state', stateFor(w))
    }
    w.on('maximize', () => displayMaximized(true))
    w.on('unmaximize', () => displayMaximized(false))
  }
  if (desk) {
    desktopDock = desktopWindow(
      w,
      () => windows.get('main'),
      () => s.prefs,
      () => lib.bounds.desktop,
      (b) => {
        lib.bounds.desktop = b
        lib.later()
      },
      () => !exiting && s.desktop && !(s.prefs.hideDeskVideo && active(s)?.video)
    )
  }
  if (main) floatingVideo = videoPip(w, () => active(s)?.video ? s.session : undefined, syncThrottling, {
    prefs: () => s.prefs,
    read: () => lib.bounds.pip,
    write: placement => {
      if (placement) lib.bounds.pip = placement
      else delete lib.bounds.pip
      lib.later()
    }
  })
  else w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.webContents.on('will-navigate', (e) => e.preventDefault())
  w.webContents.on('will-attach-webview', (e) => e.preventDefault())
  if (main) {
    w.webContents.on('did-start-navigation', (event) => {
      if (event.isMainFrame && !event.isSameDocument) disconnectDecisions()
    })
    w.webContents.on('render-process-gone', disconnectDecisions)
    w.on('closed', disconnectDecisions)
  }
  w.on('close', (e) => {
    if (exiting) return
    e.preventDefault()
    if (main) void closeMain()
    else toggleWindow(role)
  })
  w.on('closed', () => {
    windows.delete(role)
    if (main) sink.stop()
    if (role === 'mini') {
      switching?.finish(false)
      switching = undefined
      miniDock = undefined
      if (s.mini && !exiting) {
        s.mini = false
        const player = windows.get('main')
        if (player && !player.isDestroyed()) {
          // Renderer recovery is not a request to activate the player.
          present(player, 'inactive')
          if (retryOpaque) {
            s.mini = true
            show('mini', true)
            return
          }
          player.webContents.send('mini-failure', s.prefs.language === 'en'
            ? 'Mini player unavailable. Returned to the main window.'
            : '迷你播放器未能显示，已返回主窗口。')
          refresh()
        }
      }
    }
    if (desk) desktopDock = undefined
  })
  if (role === 'mini') {
    // ready-to-show may be the empty transparent page before React has received
    // its state. Only hand over once the mini strip has had a frame to paint.
    const failed = () => {
      if (!exiting && !w.isDestroyed()) w.destroy()
    }
    let opener = backgroundTest ? undefined : currentForeground()
    const deadline = setTimeout(failed, 10000)
    w.once('closed', () => clearTimeout(deadline))
    w.webContents.once('render-process-gone', failed)
    w.webContents.ipc.on('mini-ready', (event, ...args: unknown[]) => {
      if (args.length || event.senderFrame !== w.webContents.mainFrame || switching || !miniDock || exiting) return
      clearTimeout(deadline)
      const player = windows.get('main')!
      switching = playerSwitch(player, w, miniDock.shift, transparent)
      if (s.mini) {
        const activate = !passiveRetry && !miniLocked() &&
          (opener === undefined || opener === currentForeground())
        switching.switchTo(true, s.prefs.reduce, activate)
      }
      opener = undefined
      w.webContents.setBackgroundThrottling(true)
    })
    void w.loadURL(base + '#mini').catch(failed)
    return w
  }
  if (main) w.webContents.on('render-process-gone', () => {
    sink.stop()
    stageProbe.stop()
    void movieExport.cancel()
  })
  const startupForeground = main && !backgroundTest ? currentForeground() : undefined
  function presentLoadedWindow() {
    w.removeListener('ready-to-show', presentLoadedWindow)
    w.webContents.removeListener('did-finish-load', presentLoadedWindow)
    if (desk && process.platform === 'darwin')
      w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    if (main)
      acknowledge(w, (updated) => {
        // A check started immediately after launch takes precedence over the restart notice.
        if (s.updateFeedback) return
        const en = s.prefs.language === 'en'
        const message = updated
          ? en ? 'Started the new version of LightMusic' : '已启动新版 LightMusic'
          : en ? 'Update failed. Still using LightMusic' : '更新未完成，继续使用 LightMusic'
        reportUpdate(message + ' ' + app.getVersion(), updated ? 'success' : 'error', true)
      })
    if (
      main
        ? !s.mini && !(tray && s.prefs.startup === 'tray')
        : s.desktop && !desktopPaused() && !(s.prefs.hideDeskVideo && active(s)?.video)
    ) {
      const switchedAway = startupForeground !== undefined && startupForeground !== currentForeground()
      present(w, desk || switchedAway ? 'inactive' : 'normal')
    }
  }
  w.once('ready-to-show', presentLoadedWindow)
  // A Wayland compositor may withhold frame callbacks until the surface
  // is mapped. Keep the same tray/mini startup checks whichever event wins.
  const ozone = app.commandLine.getSwitchValue('ozone-platform')
  if (process.platform === 'linux' && (ozone === 'wayland' ||
    (ozone !== 'x11' && process.env.XDG_SESSION_TYPE === 'wayland')))
    w.webContents.once('did-finish-load', presentLoadedWindow)
  void w.loadURL(base + '#' + role)
  return w
}
function toggleWindow(role: 'mini' | 'desktop') {
  // An existing BrowserWindow cannot switch between opaque and transparent
  // compositing. Recreate it while the main player is still in control.
  if (role === 'mini' && !s.mini && miniDock && miniDock.transparent !== transparentMini())
    windows.get('mini')?.destroy()
  s[role] = !s[role]
  if (role === 'mini') {
    recallPlayer()
    // Leave the main window painted until the first mini frame is ready.
    if (switching) switching.switchTo(s.mini, s.prefs.reduce, !s.mini || !miniLocked())
    else if (!s.mini) show('main')
    else if (!windows.has('mini')) show('mini')
  } else if (s.desktop) show('desktop')
  else windows.get('desktop')?.hide()
  refresh()
}
function bring() {
  pointerLock.stop()
  if (s.mini) toggleWindow('mini')
  else {
    const w = show('main')
    if (w.isMinimized()) w.restore()
  }
}
const visitCredit: VisitCredit = target => {
  bring()
  windows.get('main')?.webContents.send('track-credit', target)
}
let dockSignature = ''
function refreshDock() {
  if (!app.dock) return
  const track = privateMode(s) || s.privateTrack ? undefined : active(s)
  const state = {
    name: track ? [track.title, track.artist].filter(Boolean).join(' · ') : '',
    playing:s.playing, mode:s.prefs.mode, en:s.prefs.language==='en',
    available: !!(s.queue.length || s.lists[0]?.ids.length)
  }
  const signature = JSON.stringify(state)
  if (signature === dockSignature) return
  const items = dockItems(state,action=>trayCommand(action),mode=>void command({type:'settings',patch:{mode}}))
  app.dock.setMenu(Menu.buildFromTemplate(items))
  dockSignature = signature
}
function traySnapshot(): TrayView {
  const stats=jobProgress(s.jobs)
  const { prefs: p } = s
  const t = active(s)
  const theme = windowTheme(s)
  return {
    track: t && { id: t.id, title: t.title, artist: t.artist, cover: t.cover, session: s.session, by: creditLabels(t) },
    sleep: tools.sleep.plan.sleepId ? tools.sleep.plan : undefined,
    downloadActive:stats.active+stats.waiting,downloadPaused:stats.paused,
    upcoming: s.tracks[s.queue.find(e=>e.key===s.queueView?.next)?.id??'']?.title,
    playing: s.playing,
    volume: t?.video && p.separateVideoVolume ? p.videoVolume : p.volume,
    mute: p.mute,
    available: !!(s.queue.length || s.lists[0]?.ids.length),
    liked: !!t && !!s.lists.find((l) => l.id === 'liked')?.ids.includes(t.id),
    island: !!island,
    wallpaperMode: s.windowing?.wallpaper === 'unsupported' ? undefined : s.wallpaperEnabled,
    desktop: s.desktop,
    uiFont: p.uiFont,
    locked: p.lock,
    miniLocked: s.mini && !!tray && !tray.isDestroyed() && p.miniClickThrough,
    mainClickThrough: s.mainClickThrough,
    mainTop: s.windowing?.wayland ? undefined : p.mainTop,
    mini: s.mini,
    en: p.language === 'en',
    reduce: p.reduce,
    dialog: s.materialActive ? undefined : sceneSource(s, theme, 'dialog', t?.cover),
    background: theme.background,
    foreground: theme.colors.textPrimary,
    accent: theme.colors.accent
  }
}
function trayCommand(action: TrayAction, value?: number) {
  if (action === 'mainTop') {
    if (!s.windowing?.wayland) void command({type:'settings',patch:{mainTop:!s.prefs.mainTop}})
    return
  }
  if (action === 'credit') {
    const track = active(s)
    const target = track && value !== undefined && value >= 0 && creditAt(track, value)
    if (target) visitCredit(target)
    return
  }
  if (action === 'miniUnlock') {
    void command({ type: 'settings', patch: { miniClickThrough: false } })
    return
  }
  if (action === 'sleepExtend' || action === 'sleepCancel') {
    if (!value || value !== tools.sleep.plan.sleepId || !Number.isSafeInteger(value)) return
    void command({ type: 'playbackTools', session: s.session, action: 'sleep', value: 0,
      label: action === 'sleepExtend' ? 'extend' : undefined, sleep: { id: value } })
    return
  }
  if(action==='pauseDownloads'||action==='resumeDownloads'){
    void command({type:'downloadCenter',operation:action==='pauseDownloads'?'pause':'resume'})
    return
  }
  if(action==='queue'){
    bring()
    windows.get('main')?.webContents.send('track-tool','queue')
    return
  }
  if (action === 'wallpaperMode') {
    if (!s.wallpaperEnabled) bring()
    void command({ type: 'wallpaperMode' })
    return
  }
  if (action === 'mute') {
    void command({type:'settings',patch:{mute:!s.prefs.mute}})
    return
  }
  if (action === 'volume') {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1) {
      const target = active(s)?.video && s.prefs.separateVideoVolume ? 'videoVolume' : 'volume'
      void command({type:'settings',patch:{[target]:value, mute:false}})
    }
    return
  }
  if (action === 'musicAccounts') return void command({ type: 'musicAccounts' })
  if (action === 'settings') {
    bring()
    windows.get('main')?.webContents.send('track-tool', 'settings')
  } else if (action === 'lock') {
    void command({ type: 'settings', patch: { lock: !s.prefs.lock } })
  } else if (action === 'like') {
    const t = active(s)
    if (t) void command({ type: 'like', ids: [t.id] })
  } else if (action !== 'dismiss' && action !== 'ready') void command({ type: action })
}
function nativeTrayMenu() {
  return systemTrayMenu(traySnapshot, trayCommand)
}
function createTray() {
  try {
    const trayIcon =
      process.platform === 'win32'
        ? join(root, 'logo.ico')
        : icon.resize({ width: process.platform === 'darwin' ? 18 : 32, quality: 'best' })
    tray = new Tray(trayIcon)
    if (process.platform !== 'win32') tray.on('click', bring)
    tray.on('double-click', bring)
  } catch {
    tray = undefined
  }
}
function trayActions() {
  if (!tray) return
  tray.setToolTip(appTitle)
  if (process.platform !== 'win32') tray.setContextMenu(nativeTrayMenu())
  else if (!trayMenu) {
    trayMenu = trayPanel(
      tray,
      base + '#tray',
      join(dir, '../preload/index.cjs'),
      traySnapshot,
      trayCommand,
      () => tray?.popUpContextMenu(nativeTrayMenu())
    )
  }
}
function finishClose(action: 'hide' | 'mini' | 'exit', remember = false) {
  if (action === 'hide' && !tray) return
  if (remember) {
    s.prefs.close = action
    refresh()
  }
  if (action === 'exit') app.quit()
  else if (action === 'mini') {
    if (!s.mini) toggleWindow('mini')
  } else {
    mainRecovery?.hide()
    windows.get('main')?.hide()
  }
}
function closeMain() {
  const action = s.prefs.close
  if (action === 'exit' || action === 'mini' || (action === 'hide' && tray)) return finishClose(action)
  const main = windows.get('main')
  if (!main || main.isDestroyed() || main.webContents.isCrashed()) return app.quit()
  if (!main.isVisible() || main.isMinimized()) bring()
  main.webContents.send('close-request', !!tray)
}
let lastMediaError: { session: number; reason: string; providerPlayer: boolean } | undefined
const currentMediaError = () => (lastMediaError?.session === s.session ? lastMediaError.reason : '')
let replacement: Local | undefined, lookup: AbortController | undefined
// A byte-range probe may succeed even if the decoder's next request fails.
// Keep failed versions out of automatic retries until the queue item changes.
const failedVersions = new Set<string>()
type SourceMenu = {
  token: string
  session: number
  control: AbortController
  choices: Local[]
  probes: Map<string, SourceProbe>
}
let sourceMenu: SourceMenu | undefined

// A quality check is optional. It must never turn a working stream into a
// playback failure, override a manual choice, or loop after restoring the original.
let checkedSession = -1,
  upgradedSession = -1
let upgradeTask: AbortController | undefined
let failureTask: AbortController | undefined
let providerFallback = false
let manualSource = false
let playbackLevel: AudioLevel | undefined
function playbackPrefs(level?: AudioLevel) {
  return level === undefined ? s.prefs : { ...s.prefs, playQuality: level, preferLossless: false }
}
// Keep the current stream active until a separate media element has decoded
// the requested recording at the live playhead. Only automatic upgrades must
// meet the preferred tier. A manual choice may deliberately lower quality.
type WarmTrack = {
  level?: AudioLevel
  upgrade: boolean
  id: string
  track: Local
  label?: string
  via?: string
  lx?: LxPlayback
  done: (ok: boolean) => void
}
let warming: WarmTrack | undefined
let warmSequence = 0
function warmTrack(
  track: Local,
  signal: AbortSignal,
  upgrade: boolean,
  level?: AudioLevel,
  expected?: AudioLevel
) {
  signal.throwIfAborted()
  const main = windows.get('main')!.webContents
  const id = 'handoff-' + ++warmSequence
  const session = s.session
  return new Promise<WarmTrack | undefined>((resolve) => {
    const cancel = () => done(false)
    function done(ok: boolean) {
      const item = warming
      if (item?.id !== id) return
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      warming = undefined
      if (
        ok &&
        s.playing &&
        s.session === session &&
        (expected === undefined || deliveredLevel(item.label) === expected) &&
        (!upgrade ||
          (s.prefs.autoUpgrade &&
            belowPreference(s.actualQuality, preferredAudio(s.prefs)) &&
            streamTier(item.label) &&
            !belowPreference(item.label, preferredAudio(s.prefs))))
      ) {
        resolve(item)
      } else {
        if (!main.isDestroyed()) main.send('warm-audio', { id, session, cancel: true })
        resolve(undefined)
      }
    }
    const timer = setTimeout(cancel, 8500)
    warming = { id, track, done, upgrade, level }
    signal.addEventListener('abort', cancel, { once: true })
    main.send('warm-audio', { id, session, duration: track.duration })
  })
}

async function inspectSource(menu: SourceMenu, track: Local) {
  menu.probes.delete(track.id)
  let via: string | undefined
  const signal = AbortSignal.any([menu.control.signal, AbortSignal.timeout(15000)])
  const result = await inspectSourceQuality(track.source, signal, async (level, attempt) => {
    const response = await playbackStream(track, 'bytes=0-16383', attempt, playbackPrefs(level))
    try {
      const label = qualityLabel(track, response)
      const provider = deliveredSource(track, response)
      if (provider !== track.source) via = provider
      const origin = active(s)
      if (
        origin &&
        track.id !== origin.id &&
        (track.source === 'HF' || track.source === 'GG') &&
        origin.duration > 0 &&
        track.duration > 0 &&
        Math.abs(origin.duration - track.duration) > Math.max(3, origin.duration * 0.02)
      )
        throw Error('different recording')
      return label
    } finally {
      await response.body?.cancel().catch(() => {})
    }
  })
  if (result && sourceMenu === menu) {
    if (via) result.via = via
    if (track.duration > 0) result.duration = track.duration
    menu.probes.set(track.id, result)
  }
  return result
}
function menuTrack(menu: SourceMenu, id: string) {
  if (active(s)?.id === id) return lib.data[id]
  if (replacement?.id === id) return replacement
  return menu.choices.find((t) => t.id === id)
}

function checkPlaybackQuality() {
  const t = active(s)
  if (
    !s.prefs.autoUpgrade ||
    failureTask ||
    !s.playing ||
    s.session !== s.startedSession ||
    checkedSession === s.session ||
    replacement ||
    manualSource ||
    sourceMenu ||
    !t?.source ||
    sourceManifest(t.source)?.group === 'program' ||
    !!t.programId ||
    t.video ||
    !t.title ||
    !t.artist ||
    !t.album ||
    !(t.duration > 0) ||
    !belowPreference(s.actualQuality, preferredAudio(s.prefs))
  )
    return
  checkedSession = s.session
  void switchSource('upgrade')
}
function restoreAfterUpgrade() {
  if (s.session !== upgradedSession || !replacement || !s.playing) return false
  select(s.current, true, s.time)
  checkedSession = s.session
  refresh()
  return true
}
function cancelSourceMenu() {
  sourceMenu?.control.abort()
  sourceMenu = undefined
}
function matchingReference(t: Local) {
  // Forum entries can omit the length. Never borrow a replacement's clock.
  const duration = t.duration || lib.data[t.id]?.duration || (!replacement ? s.duration : 0)
  return duration > 0 && !t.duration ? { ...t, duration } : t
}
async function findSources(session: number, token: string, currentOnly: boolean) {
  const t = active(s)
  if (!t?.source || t.video || session !== s.session) return []
  if (upgradeTask) checkedSession = -1
  upgradeTask?.abort()
  cancelSourceMenu()
  const menu: SourceMenu = { token, session, control: new AbortController(), choices: [], probes: new Map() }
  sourceMenu = menu
  if (currentOnly) return []
  const signal = AbortSignal.any([menu.control.signal, AbortSignal.timeout(11500)])
  const matches = await alternatives(matchingReference(t), signal, true)
  if (sourceMenu !== menu || s.session !== session) return []
  menu.choices = matches.filter((item) => item.id !== replacement?.id)
  return menu.choices.map(publicInfo)
}
async function probeRecording(item: Local, signal: AbortSignal, level: AudioLevel) {
  const probeMs = item.source === 'QQ' && s.prefs.javaResolvers ? 6500 : 3500
  return probeStream(item, AbortSignal.any([signal, AbortSignal.timeout(probeMs)]), level)
}
async function probeStream(item: Local, signal: AbortSignal, level: AudioLevel) {
  const r = await playbackStream(item, 'bytes=0-1023', signal, playbackPrefs(level))
  const label = qualityLabel(item, r)
  await r.body?.cancel().catch(() => {})
  return label
}
async function switchSource(
  request:
    'failure' | 'upgrade' | { token: string; session: number; id: string; quality?: AudioLevel } = 'failure'
) {
  const choice = typeof request === 'string' ? undefined : request
  const automatic = !choice
  const upgrade = request === 'upgrade'
  const t = active(s),
    session = s.session
  const en = s.prefs.language === 'en'
  const expired = en ? 'Track changed. Reopen the source picker.' : '曲目已变更，请重新打开换源窗口'
  if (!t?.source || t.video) return automatic ? '' : expired
  const menu = choice ? sourceMenu : undefined
  let chosen: Local | undefined
  if (choice) {
    if (!menu || menu.session !== session || choice.session !== session || menu.token !== choice.token)
      return expired
    chosen = menuTrack(menu, choice.id)
    if (!chosen) return expired
  }
  lookup?.abort()
  const task = (lookup = new AbortController())
  if (upgrade) upgradeTask = task
  if (request === 'failure') failureTask = task
  const cancelled = () => task.signal.aborted || menu?.control.signal.aborted || session !== s.session
  try {
    const signals = [task.signal, AbortSignal.timeout(automatic ? 11000 : s.prefs.mediaTimeout * 1000)]
    if (menu) signals.push(menu.control.signal)
    const signal = AbortSignal.any(signals)
    if (automatic && replacement) failedVersions.add(replacement.id)
    const preferred = preferredAudio(s.prefs)
    const probeResult = choice && menu?.probes.get(choice.id)
    const verified = probeResult?.verified.find((o) => o.level === choice?.quality)
    const expected = verified?.tier
    // Confirming the exact rendition already playing must not start a second
    // network request or risk interrupting playback on a slow connection.
    if (
      choice &&
      verified &&
      chosen === (replacement || lib.data[t.id]) &&
      s.playing &&
      s.startedSession === session &&
      !s.deferred &&
      !s.error &&
      !s.lxPlayback?.used &&
      s.embeddedSource === probeResult?.via &&
      s.actualQuality === verified.label &&
      deliveredLevel(s.actualQuality) === expected
    ) {
      cancelSourceMenu()
      failedVersions.clear()
      manualSource = true
      playbackLevel = choice.quality
      return ''
    }
    const batches = chosen
      ? [[chosen]]
      : alternativeBatches(matchingReference(t), signal, upgrade ? 'upgrade' : 'automatic')
    for await (const candidates of batches) {
      if (cancelled() || (automatic && !s.playing)) return automatic ? '' : expired
      // For a running track the second decoder performs the validation itself.
      // Avoid another probe in front of the user's choice.
      const manualHandoff = !!choice && s.playing && s.startedSession === session && !s.deferred && !s.error
      const probe = automatic ? probeRecording : probeStream
      let selection: { track: Local; request?: AudioLevel } | undefined
      let stage: WarmTrack | undefined
      if (chosen) {
        selection = { track: chosen, request: choice?.quality }
        if (manualHandoff) {
          stage = await warmTrack(chosen, signal, false, choice?.quality, expected)
        } else {
          const label = await probe(chosen, signal, choice?.quality ?? preferred)
          if (expected !== undefined && deliveredLevel(label) !== expected)
            return en
              ? 'The provider changed quality. Recheck the source.'
              : '音源返回的音质已变化，请重新检测'
          if (cancelled() || signal.aborted) return expired
        }
      } else {
        const eligible = candidates.filter((c) => !failedVersions.has(c.id))
        while (eligible.length && !signal.aborted) {
          selection = await chooseRendition(eligible, preferred, signal, probe, upgrade)
          if (cancelled() || !s.playing) return ''
          if (!selection || !upgrade) break
          if (!s.prefs.autoUpgrade || !belowPreference(s.actualQuality, preferredAudio(s.prefs))) return ''
          stage = await warmTrack(selection.track, task.signal, true, selection.request)
          if (cancelled() || !s.playing) return ''
          if (stage) break
          // A successful range probe may still downgrade or fail at the live playhead.
          // Try the remaining exact matches once each, keeping the original deck alive.
          eligible.splice(eligible.indexOf(selection.track), 1)
          selection = undefined
        }
        if (!selection) {
          signal.throwIfAborted()
          continue
        }
      }
      const candidate = selection.track
      if (manualHandoff && (!stage || cancelled())) {
        if (menu !== sourceMenu || session !== s.session) return expired
        if (task.signal.aborted)
          return en ? 'Switch cancelled. Playback unchanged.' : '换源已取消，当前播放未变'
        if (expected !== undefined)
          return en
            ? 'Could not verify the selected quality. Playback unchanged.'
            : '未能确认所选音质，已保留当前播放'
        return en ? 'Could not prepare this source. Playback unchanged.' : '新音源未能就绪，已保留当前播放'
      }
      const original = candidate.id === t.id
      cancelSkip()
      cancelSourceMenu()
      // A staged switch can replace the live decoder without a new session.
      // Its old spare deck and selected rendition no longer describe the loop.
      if (isSingleRepeat(s)) {
        foliaScan.stop()
        autoMix.stop()
        nextSource?.cancel()
        nextSource = undefined
        nextQuality = undefined
      }
      if (!automatic) failedVersions.clear()
      manualSource = !automatic
      if (!automatic) providerFallback = false
      playbackLevel = selection.request
      replacement = original ? undefined : candidate
      lastMediaError = undefined
      if (!s.duration && candidate.duration) s.duration = candidate.duration
      s.actualSource = replacement?.source
      s.actualRecording = replacement ? publicInfo(replacement) : undefined
      s.handoff = stage?.id
      s.embeddedSource = stage?.via
      s.lxPlayback = stage?.lx
      s.actualQuality = stage?.label
      // A prepared switch keeps the playback clock, lyric scroll and WASAPI
      // device alive. The unique handoff ID selects the already playing deck.
      if (!stage) {
        // A source can fail while the worklet is already feeding silence.
        // Invalidate the old decoder's token without restarting the sink.
        if (request === 'failure' && s.startedSession !== session && s.pcmSession === undefined)
          sink.continueOpening(session, session + 1)
        s.pcmSession = undefined
        styleDirector.reopen(++s.session)
      }
      s.playing = automatic || s.playing || !!s.error
      s.error = ''
      const key = s.session
      upgradedSession = upgrade ? key : -1
      s.deferred = false
      refresh()
      if (!s.lines.length)
        void lyrics(candidate)
          .then((l) => {
            if (
              l?.lyric &&
              key === s.session &&
              (replacement || lib.data[t.id]) === candidate &&
              !s.lines.length &&
              key !== manualLyricSession
            ) {
              displayLyrics(s, refresh, l)
              refresh()
            }
          })
          .catch(() => {})
      return ''
    }
  } catch {
    if (cancelled()) return automatic ? '' : expired
  } finally {
    if (upgradeTask === task) upgradeTask = undefined
    if (failureTask === task) failureTask = undefined
  }
  if (upgrade) return ''
  if (cancelled()) return automatic ? '' : expired
  if (!automatic)
    return en ? 'This version is unavailable. Try another source.' : '该版本暂时无法播放，请选择其他音源'
  if (s.playing)
    finishAudioFailure(
      currentMediaError() ||
        (s.prefs.language === 'en' ? 'No matching playable recording' : '当前来源不可播放，未找到匹配版本')
    )
  return s.prefs.language === 'en' ? 'No matching playable recording' : '未找到可播放的匹配版本'
}
let probeId = 0
let videoProbeIssue = ''
let pendingProbe: { id: number; trackId: string; done: (value: boolean | undefined) => void } | undefined
let failureTimer: ReturnType<typeof setTimeout> | undefined
function cancelSkip() {
  clearTimeout(failureTimer)
  failureTimer = undefined
}
let pendingMedia: AbortController | undefined
function abortProbe() {
  pendingMedia?.abort()
  pendingMedia = undefined
  const req = pendingProbe
  if (!req) return
  req.done(undefined)
  const main = windows.get('main')
  if (main && !main.isDestroyed()) main.webContents.send('probe', { id: req.id })
}
function prepareVideo(id: string) {
  abortProbe()
  const track = s.tracks[id]
  return new Promise<boolean | undefined>((resolve) => {
    const token = ++probeId,
      session = s.session
    const timer = setTimeout(() => {
      done(false)
    }, 14500)
    function done(ok: boolean | undefined) {
      if (pendingProbe?.id !== token) return
      clearTimeout(timer)
      pendingProbe = undefined
      resolve(session === s.session && s.tracks[id] === track ? ok : undefined)
    }
    videoProbeIssue = ''
    pendingProbe = { id: token, trackId: id, done }
    windows.get('main')!.webContents.send('probe', { id: token, track })
  })
}
const unavailableVideo = () =>
  videoProbeIssue ||
  (s.prefs.language === 'en' ? 'Video is unavailable. Playback unchanged.' : '视频不可用，原播放状态已保留')
function rememberMusic(playing = s.playing) {
  if (active(s) && !active(s).video)
    interrupted = { ...queueEdits.snapshot(s), playing }
}
function playbackFailure(reason: string) {
  if (failureTimer) return
  queueEdits.failure(s.current,true)
  lib.historyBook.finish('failed')
  const session = s.session
  s.playing = false
  const t = active(s)
  const skip = !tools.sleep.plan.waitingKey && s.prefs.skipFailed && s.queue.length >= 2 && ![100, 101].includes(s.prefs.mode)
  if (!skip) tools.sleep.end('failed')
  fail(reason, t?.source && sourceManifest(t.source)?.group === 'program' ? t.id : undefined)
  if (!skip) return
  failureTimer = setTimeout(() => {
    failureTimer = undefined
    if (s.session !== session || !s.error || s.playing || !s.prefs.skipFailed || pendingProbe) return
    const next = failures.next(s.queue, s.current, s.prefs.mode, order, s.prefs.skipLimit)
    if (!next || (tools.sleep.plan.remainingTracks && isXmLive(lib.data[s.queue.find(e => e.key === next)?.id ?? '']))) {
      if (tools.sleep.end(next ? 'live' : 'failed')) refresh()
      return
    }
    const item = s.queue.find((e) => e.key === next)
    if (item && s.tracks[item.id]?.video) {
      void advanceVideo(next, true)
      return
    }
    select(next, true, 0, { afterFailure: true })
    refresh()
  }, 2000)
}
function playbackStarted() {
  if (s.startedSession !== s.session) order.started(s.current)
  queueEdits.failure(s.current,false)
  s.startedSession = s.session
  checkPlaybackQuality()
  failures.reset()
  const t = active(s)
  if (!t) return
  lib.historyBook.begin(t, !!lib.data[t.id]?.episodeReceipt)
  s.error = ''
  refresh()
}
function finishAudioFailure(reason: string) {
  if (providerFallback && startMePlayback()) return
  playbackFailure(reason)
}
function recoverAudio(reason: string) {
  if (!s.playing || (failureTask && !failureTask.signal.aborted)) return
  if (restoreAfterUpgrade()) return
  upgradeTask?.abort()
  const track = active(s)
  if (!replacement) providerFallback = lastMediaError?.session === s.session && lastMediaError.providerPlayer
  // A protected episode may still have an independently playable copy.
  // Keep the site's player available even if a replacement fails after probing.
  if (s.prefs.autoSwitch && track?.source && !isXmLive(track)) void switchSource()
  else finishAudioFailure(currentMediaError() || reason)
}
function clearPlaybackSource() {
  replacement = undefined
  providerFallback = false
  s.handoff = undefined
  manualSource = false
  playbackLevel = undefined
  failedVersions.clear()
  s.actualSource = undefined
  s.actualRecording = undefined
  s.embeddedSource = undefined
  s.lxPlayback = undefined
  s.actualQuality = undefined
  s.biliDelivery = undefined
}
function startMePlayback() {
  const track = lib.data[active(s)?.id ?? '']
  const id = String(track?.remote?.id ?? '')
  if ((track?.source !== 'ME' && track?.source !== 'XM') || track.path || track.video || !/^[1-9]\d{0,19}$/.test(id))
    return false
  const provider = track.source
  clearPlaybackSource()
  // Retire the failed media decoder. Delayed errors and clocks from it must
  // never advance the queue or overwrite the provider's position.
  const token = ++s.session
  styleDirector.reopen(token)
  lastMediaError = undefined
  s.mePlayback = 'loading'
  s.outputInfo = ''
  s.pcmSession = undefined
  sink.stop()
  function finish(failed: boolean) {
    if (token !== s.session || exiting) return
    closeMePlayer()
    if (failed) {
      playbackFailure(
        provider === 'XM'
          ? s.prefs.language === 'en' ? 'Unable to start the Ximalaya player. Try the source page.' : '喜马拉雅官网播放未能启动，请在原站检查该声音或重试'
          : s.prefs.language === 'en'
          ? 'Missevan playback unavailable. Check access on the source page.'
          : '猫耳授权播放不可用，请到原站核对收听权限或重试'
      )
      return
    }
    completedEpisode()
    s.deferred = true
    s.time = 0
    // Stop-after-track keeps the same queue entry and session. Otherwise the
    // renderer's last clock wins over the reset position in the state update.
    broadcast('clock', { session: token, time: 0, duration: s.duration, bins: [], peak: 0 })
    move(1, true)
  }
  try {
    mePlayer = new MePlayer(token, id, dir, {
      finish,
      clock(time, duration, running) {
        if (token !== s.session || !mePlayer || exiting) return
        s.duration = duration
        const { a, b } = s.tools || {}
        if (s.playing && a != null && b != null && time >= b) {
          time = a
          s.time = a
          mePlayer.sync(s)
        }
        s.time = time
        if (running && s.playing && s.mePlayback === 'loading') {
          s.mePlayback = 'ready'
          playbackStarted()
        }
        recordListening(time, running)
        if (!tools.tick()) broadcast('clock', { session: token, time, duration, bins: [], peak: 0 })
      }
    }, provider, provider === 'XM' ? track.duration : 0)
    refresh()
  } catch {
    finish(true)
  }
  return true
}
let nextSource: NextSource | undefined
let nextQuality: { id: string; key?: string; session: number; label: string; via?: string; lx?: LxPlayback } | undefined
let lyricRequest: AbortController | undefined
let manualLyricSession = -1
function select(key: string, play = true, time = 0, options: {
  afterFailure?: boolean; prepared?: boolean; explicit?: boolean; requested?: boolean; startup?: boolean
} = {}) {
  const { afterFailure, prepared, explicit, requested } = options
  play = tools.sleep.select(key, play, !!requested)
  if (key !== s.current) lib.historyBook.finish('changed')
  order.loading(key)
  if (mePlayer) closeMePlayer()
  s.stopping = false
  // A promoted decoder already feeds the same mixer. Keep the native process,
  // worklet token and both HLS manifests alive until the overlap has finished.
  if (prepared) {
    s.pcmSession ??= s.session
    releaseStreams(new Set([active(s)?.id ?? '', s.next ?? '']))
  } else {
    s.pcmSession = undefined
    sink.stop()
    s.outputInfo = ''
    releaseStreams()
  }
  abortProbe()
  cancelSkip()
  if (!afterFailure) failures.reset()
  lookup?.abort()
  cancelSourceMenu()
  // The spare has already opened the effective recording through the queue
  // ID. Keep that mapping for range reads, but retire the one-shot stage ID.
  const repeat = prepared && key === s.current && isSingleRepeat(s)
  if (repeat) s.handoff = undefined
  else clearPlaybackSource()
  const t = lib.data[s.queue.find((e) => e.key === key)?.id ?? '']
  if (t && !t.video && (key !== s.current || options.startup && s.prefs.foliaDisplay.director?.strategy === 'bpm'))
    styleDirector.begin(s.prefs, t, s.session + 1, privateMode(s) || !!s.privateTrack, t.playbackNotes?.measurement?.bpm)
  else styleDirector.cancel()
  s.styleTempo = styleDirector.status
  if (!s.prefs.keepEffects && t && !t.video && key !== s.current && s.current) {
    resetTrackEffects(s.prefs)
    lib.deviceEffects.afterTrackReset(s.prefs)
  }
  s.songReadings = t ? lib.readings.get(t.id) : undefined
  s.transitionFrom = undefined
  const adjusted = tools.start(t, key, time)
  time = explicit ? Math.min(time, t?.duration || time) : adjusted
  const session = ++s.session
  // Restore the paused decoder at the saved position. Reuse this session on
  // first play, but don't open a live station or a video in the background.
  const prebuffer = options.startup && !t?.video && !isXmLive(t)
  s.deferred = !!t?.remote && !play && !prebuffer
  const same = key === s.current && (s.lines.length > 0 || !!s.lyricGraphic) && play
  Object.assign(s, {
    current: t ? key : '',
    lines: same ? s.lines : [],
    time,
    duration: (repeat && s.duration) || t?.duration || 0,
    playing: !!t && play,
    playbackErrorId: undefined,
    error: ''
  })
  if (same) {
    if (manualLyricSession === session - 1) manualLyricSession = session
    return
  }
  loadSongLyrics(t)
}
function loadSongLyrics(t?: Local, rematching = false) {
  const { session, current: key } = s
  if (session === manualLyricSession) return
  lyricRequest?.abort()
  if (!rematching) displayLyrics(s, refresh, {})
  s.lyricLookup = s.lyricProvider = undefined
  if (!t) return
  const request = (lyricRequest = new AbortController())
  s.loadingLyrics = true
  void (async () => {
    const report: NonNullable<State['lyricLookup']> = {}
    const songLyrics = (track:Local, signal:AbortSignal) => memoryRecords.lyric(
      track, signal, lyrics, () => s.prefs.lyricMemory && !privateMode(s) && !s.privateTrack && !!track.source && !listener(track.source)
    )
    const progress = (snapshot: NonNullable<State['lyricLookup']>) => {
      if (request.signal.aborted || session !== s.session || key !== s.current || session === manualLyricSession) return
      s.lyricLookup = snapshot
      refresh()
    }
    const data = await resolveLyrics(t, s.prefs.onlineLyrics, request.signal, { search, lyrics:songLyrics, progress }, s.prefs.localLyricsPriority, {...s.prefs}, report).catch(
      () => undefined
    )
    if (
      request.signal.aborted ||
      session !== s.session ||
      key !== s.current ||
      session === manualLyricSession ||
      (s.handoff && s.lines.length)
    )
      return
    s.lyricLookup = report
    s.lyricProvider = data && (data.matchedSource || (!t.path ? t.source : undefined))
    displayLyrics(s, refresh, data && !data.matchedSource ? { ...data, translation: data.translation || t.translation } : data ?? {})
    refresh()
  })()
}
let interrupted: (QueueSnapshot & {playing:boolean}) | undefined
function finishVideo() {
  if (!active(s)?.video) return
  const before = interrupted
  interrupted = undefined
  if (before) {
    s.queue = before.queue
    order.restore(before.plan,before.queue,before.current)
    queueEdits.invalidate()
    select(before.current, before.playing && s.prefs.resumeVideo, before.time)
  } else {
    select('')
  }
  refresh()
}
async function advanceVideo(key: string, auto: boolean, requested = false) {
  const session = s.session
  const start = s.queue.findIndex((e) => e.key === key)
  if (start < 0) return
  const list = s.queue.slice(start).filter((e) => s.tracks[e.id]?.video)
  const max = auto && s.prefs.videoMode === 'next' && s.prefs.skipFailed ? 1 + s.prefs.skipLimit : 1
  for (const item of list.slice(0, max)) {
    const ok = await prepareVideo(item.id)
    if (ok === undefined || session !== s.session || !s.queue.some((e) => e.key === item.key)) return
    if (!ok) continue
    // A failed audio item may already be paused when it requests a video
    // fallback. Only discard it if playback stopped during the probe.
    if (auto && !s.playing && (!s.error || s.tools?.sleepResult)) return
    rememberMusic(!auto && s.playing)
    select(item.key, true, 0, { requested })
    order.reset(item.key)
    refresh()
    return
  }
  if (!auto) return unavailableVideo()
  tools.sleep.end('failed')
  s.playing = false
  fail(s.prefs.language === 'en' ? 'No playable video found' : '没有可继续播放的视频')
}
function completedEpisode(){
  if (s.privateTrack || privateMode(s)) return
  const id=active(s)?.id
  const receipt=id&&lib.data[id]?.episodeReceipt
  if(receipt&&s.duration>0&&s.time>=s.duration-Math.min(8,s.duration*.1)){
    receipt.finished=Date.now()
    lib.later()
  }
}
async function allowLive(id: string) {
  const plan = tools.sleep.plan
  if (!plan.remainingTracks || plan.waitingKey || !isXmLive(lib.data[id])) return true
  const { session } = s
  const en = s.prefs.language === 'en'
  bring()
  const answer = await ask({
    kind: 'warning',
    title: en ? 'Live streams do not count as tracks' : '直播不计曲数',
    description: en ? 'Use a 30-minute timer or cancel the timer to play this stream.' : '可改为 30 分钟倒计时，或取消定时再播放直播。',
    confirm: en ? 'Use 30 minutes' : '改用 30 分钟',
    alternate: en ? 'Cancel timer and play' : '取消定时并播放'
  })
  if (session !== s.session || plan !== tools.sleep.plan || !['confirm', 'alternate'].includes(answer)) return false
  tools.sleep.command({ type: 'playbackTools', session, action: 'sleep', value: answer === 'confirm' ? 30 : 0,
    sleep: { id: plan.sleepId, quitAfter: plan.quitAfter, fadeSeconds: plan.fadeSeconds } })
  refresh()
  return true
}
async function move(step = 1, auto = false, prepared = false, position = 0) {
  if (auto) lib.historyBook.finish('ended')
  cancelSkip()
  abortProbe()
  if (auto && tools.sleep.boundary()) {
    s.playing = false
    refresh()
    return
  }
  if (active(s)?.video && auto) {
    if (s.prefs.videoMode === 'repeat') {
      select(s.current)
      refresh()
      return
    }
    if (s.prefs.videoMode === 'next') {
      const next = s.queue
        .slice(s.queue.findIndex((e) => e.key === s.current) + 1)
        .find((e) => s.tracks[e.id]?.video)
      if (next) {
        void advanceVideo(next.key, true)
        return
      }
    }
    tools.sleep.end('empty')
    s.playing = false
    refresh()
    return
  }
  const key = order.peek(s.queue, s.current, s.prefs.mode, step, auto)
  if (!key) {
    if (auto || tools.sleep.plan.waitingKey) tools.sleep.end(auto ? 'empty' : 'skipped')
    if (auto && s.current && order.plan.retire === s.current) {
      s.queue=s.queue.filter(e=>e.key!==s.current)
      select('',false)
    }
    s.playing = false
    refresh()
    return
  }
  const target = s.queue.find((e) => e.key === key)
  if (target && tools.sleep.plan.remainingTracks && isXmLive(lib.data[target.id])) {
    if (auto) {
      tools.sleep.end('live')
      refresh()
      return
    }
    if (!(await allowLive(target.id)) || !s.queue.includes(target)) return
  }
  if (target && s.tracks[target.id]?.video && key !== s.current) {
    return advanceVideo(key, auto)
  }
  if (target && !s.tracks[target.id]?.video) interrupted = undefined
  const retiring = order.plan.retire === s.current && step > 0
  if (!(auto && s.prefs.mode === 101 && !order.plan.once && !retiring)) order.accept(key, step, s.queue.length)
  if (retiring) {
    s.queue = s.queue.filter(e=>e.key!==s.current)
    if (key===s.current) {
      select('')
      refresh()
      return
    }
  }
  const previousSession = s.session
  const substitute = prepared && nextSource?.matches(s, lib.data[target?.id ?? '']) && nextSource.key === key
    ? nextSource.selected : undefined
  const quality = nextQuality
  select(key, true, position, { prepared, explicit: position > 0 })
  if (prepared) {
    s.transitionFrom = previousSession
    if (substitute) {
      replacement = substitute.track
      playbackLevel = substitute.request
      s.actualSource = replacement.source
      s.actualRecording = publicInfo(replacement)
    }
    if (quality && quality.key === key && quality.id === target?.id && quality.session === previousSession) {
      s.actualQuality = quality.label
      s.embeddedSource = quality.via
      s.lxPlayback = quality.lx
    }
  }
  refresh()
}
function toggle() {
  tools.sleep.dismiss()
  s.stopping = false
  abortProbe()
  cancelSkip()
  lookup?.abort()
  if (!active(s)) {
    if (!s.queue.length) s.queue = entries(s.lists[0].ids)
    const first=order.peek(s.queue,'',s.prefs.mode)
    if(first)order.accept(first,1,s.queue.length)
    select(first || '')
  } else if (s.deferred && !s.error) {
    // Keep the prepared lyrics and any user-selected recording on first play.
    s.deferred = false
    s.playing = true
    s.pcmSession = undefined
    styleDirector.reopen(++s.session)
  } else if (s.error || s.deferred) select(s.current, true, s.time)
  else s.playing = !s.playing
  if (!s.playing && upgradeTask) checkedSession = -1
  if (s.playing) checkPlaybackQuality()
  refresh()
}
const musicCare = new MusicCare()
const musicImport = new MusicImport()
async function pickMusic(kind: 'files' | 'folder') {
  const r = await dialog.showOpenDialog(windows.get('main')!, {
    properties: [kind === 'files' ? 'openFile' : 'openDirectory', 'multiSelections'],
    filters: [
      {
        name: '媒体',
        extensions: [
          'mp3',
          'm4a',
          'wav',
          'ogg',
          'opus',
          'aac',
          'flac',
          'aiff',
          'aif',
          'mp4',
          'm4v',
          'mov',
          'webm',
          'mkv',
          'm3u8',
          'flv'
        ]
      }
    ]
  })
  return r.canceled ? [] : r.filePaths
}

async function addFiles(paths: string[], listId = 'local'): Promise<ImportOutcome> {
  if (!paths.length) return { kind: 'cancelled' }
  const list = s.lists.find((l) => l.id === listId)
  if (!list) return { kind: 'listMissing' }
  const scanned = (await scan(paths, s.prefs, cache, scanOptions(lib)))
    .filter(t=>listId!=='local'||!lib.excludedMusic.has(t.id))
  if (!s.lists.includes(list)) return { kind: 'listMissing' }
  if (!scanned.length && paths.length === 1) {
    try {
      await fs.promises.access(paths[0], fs.constants.R_OK)
    } catch {
      return { kind: 'failed' }
    }
    if (!s.lists.includes(list)) return { kind: 'listMissing' }
  }
  const data=lib.data
  const tracks=await importCopies(data,scanned,s.prefs.language==='en',ask)
  if (!tracks || data!==lib.data) return { kind:'cancelled' }
  if (!s.lists.includes(list)) return {kind:'listMissing'}
  const result = importOutcome(tracks, list.ids)
  lib.add(tracks.filter(t=>data[t.id]!==t))
  if (list.id === 'liked') {
    const before=s.favoriteNotice?.id
    await favorites.setTracks(tracks.map(t=>t.id), true)
    if (s.favoriteNotice?.id!==before && s.favoriteNotice?.error) return {kind:'failed'}
  } else list.ids = appendUnique(list.ids, tracks.map((t) => t.id))
  refresh()
  return result
}

async function importFiles(paths: string[], listId = 'local') {
  const result = await addFiles(paths, listId)
  const en = s.prefs.language === 'en'
  if (result.kind === 'cancelled') return ''
  if (result.kind === 'listMissing') return en ? 'Playlist unavailable' : '歌单不可用'
  if (result.kind !== 'imported') return en ? 'No media found' : '没有可导入的音乐'
  if (en) return result.added ? 'Added ' + result.added + ' tracks' : 'Updated existing tracks'
  return result.added ? '已添加 ' + result.added + ' 首曲目' : '曲目已存在，已更新信息'
}
function applyTheme(id: string) {
  if (![...catalog.themes, ...s.themes].some((x) => x.id === id) || s.themeArchive.includes(id))
    id = 'default'
  s.prefs.theme = id
  s.themeRecent = [id, ...s.themeRecent.filter((i) => i !== id)].slice(0, 10)
}
async function confirmClear(label: string, count: number, listening = false, scoped = false) {
  if (!count && !listening) return false
  const en = s.prefs.language === 'en'
  return (await ask({
    kind: 'remove',
    danger: true,
    title: en ? 'Clear ' + label + '?' : '清空' + label + '？',
    description: scoped
      ? (en ? 'Clear visible history and its report contributions, including older device records. Other accounts and media files are kept.'
        : '清空当前可见的历史记录及对应的报告统计，包含本机旧记录。其他账号的记录和磁盘文件会保留。')
      : listening
      ? (en ? 'All playback history and reports for every year will be deleted. Files, bookmarks and separate long media positions are kept.'
        : '将清空播放历史和所有年份的听歌报告，无法撤销。文件、书签及独立保存的长音频进度会保留。')
      : en ? 'This will permanently remove ' + count + ' history entries. Your files are kept.'
      : '将移除 ' + count + ' 条记录，无法撤销。磁盘上的文件会保留。',
    confirm: en ? 'Clear history' : '清空记录'
  })) === 'confirm'
}

async function confirmPreset(name: string, background: boolean, replace: boolean) {
  const en = s.prefs.language === 'en'
  const type = background ? (en ? 'background preset' : '背景预设') : (en ? 'effect preset' : '音效预设')
  const label = replace ? (en ? 'Replace' : '覆盖') : (en ? 'Delete' : '删除')
  return (await ask({
    kind: 'settings',
    danger: true,
    title: en ? label + ' ' + type + '?' : label + type + '？',
    description: replace
      ? en ? 'The saved preset will be replaced with your current settings.' : '当前设置将覆盖同名预设，原有设置无法恢复。'
      : en ? 'This removes the saved preset. Current settings are kept.' : '只删除已保存的预设，当前设置会保留。',
    items: [{ title: name }],
    confirm: label
  })) === 'confirm'
}

function seekInSession(main: BrowserWindow, session: number, time: number) {
  if (session !== s.session || !Number.isFinite(time) || !(s.duration > 0)) return
  if (sourceMenu) lookup?.abort()
  else upgradeTask?.abort()
  if (s.stopping) {
    s.stopping = false
    refresh()
  }
  lib.listening.resetClock()
  s.time = Math.min(s.duration, Math.max(0, time))
  if (!mePlayer) main.webContents.send('seek', { time: s.time, session })
  if (tools.sleep.plan.timer) refresh()
  return true
}

let directoryLoad: AbortController | undefined

async function directoryTracks(key: string, task: AbortController, purpose: 'play' | 'download') {
  const item = entities.get(key) ?? s.favorites.find((e) => entityKey(e) === key)
  const kind = item && directoryKind(item)
  if (!item || !kind) return
  const source = item.source || 'NC'
  const deadline = AbortSignal.any([task.signal, AbortSignal.timeout(180000)])
  // One snapshot keeps the same playlist order across all pages.
  const pages = requireSource(source).downloadPages?.(kind, item.id)
  const result = await readDirectory(source, kind, item.id, (section, id, page) => {
    deadline.throwIfAborted()
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(15000)])
    return pages ? pages(page, signal) : browse(section, id, page, signal, source)
  }, purpose)
  deadline.throwIfAborted()
  return { ...result, name: item.name, source }
}

async function playDirectory(key: string) {
  abortProbe()
  const task = new AbortController()
  pendingMedia = task
  const session = s.session, queue = s.queue, request = ++downloadRequest
  const en = s.prefs.language === 'en'
  const stale = () => task.signal.aborted || exiting || session !== s.session ||
    request !== downloadRequest || queue !== s.queue
  try {
    const result = await directoryTracks(key, task, 'play')
    if (stale()) return ''
    if (!result) return en ? 'Reopen this directory and try again' : '请重新打开此目录后重试'
    const songs = result.songs.filter(t => canQueueDirectorySong(t, result.source))
    if (!songs.length) return en ? 'No playable songs in this directory' : '这个目录没有可播放的歌曲'
    putSongs(songs)
    const skipped = result.missing + result.songs.length - songs.length
    return command({ type: 'play', ids: songs.map(t => t.id), session, origin: result.name.slice(0, 180) })
      .then(message => {
        if (message || !skipped || s.session === session || active(s)?.id !== songs[0].id) return message
        return en ? `Skipped ${skipped} unavailable track${skipped === 1 ? '' : 's'}` : `已跳过 ${skipped} 首不可用歌曲`
      })
  } catch (error) {
    if (stale()) return ''
    if (error instanceof KugouMemberError) return memberRestrictionMessage(en, error.restriction)
    if (error instanceof Error && error.message === 'Directory preview')
      return en ? 'Only part of this directory is available. Open it to choose tracks.' : '来源仅提供部分内容，请进入详情选择播放'
    if (error instanceof Error && error.message === 'Directory limit')
      return en ? 'Directory too large. Select tracks to play.' : '目录过大，请进入详情分批选择播放'
    return en ? 'Could not load the full directory. Try again.' : '未能完整读取目录，请稍后重试'
  } finally {
    if (pendingMedia === task) pendingMedia = undefined
  }
}

async function downloadDirectory(c: DirectoryRequest) {
  const en = s.prefs.language === 'en'
  if (directoryLoad) return en ? 'Another directory is being prepared' : '已有目录正在准备下载'
  const task = new AbortController()
  directoryLoad = task
  const tooMany = en ? 'Select up to 10,000 tracks per batch' : '一次最多下载 1 万首，请分批选择'
  try {
    let missing = 0, duplicates = 0, partial = false
    let source: string | undefined
    let name = c.name
    let songs: Local[]
    if (c.key) {
      const result = await directoryTracks(c.key, task, 'download')
      if (!result) return en ? 'Reopen this directory and try again' : '请重新打开此目录后重试'
      songs = result.songs
      source = result.source
      partial = result.partial
      missing = result.missing
      duplicates = result.duplicates
      name = result.name
    } else {
      songs = [...new Set(c.ids)].map(id => lib.data[id])
      duplicates = (c.ids?.length || 0) - songs.length
    }
    const { available, skipped, pending, alternatives } = directoryCandidates(
      songs, s.jobs, s.prefs.downloadSwitch, source, !!listener('NC')
    )
    if (!available.length) {
      if (pending) return en ? 'All eligible tracks are already queued' : '可下载的曲目已在下载队列中'
      return en ? 'No downloadable tracks in this directory' : '此目录中没有可下载的曲目'
    }
    if (available.length > directoryLimit) return tooMany
    return await downloads.enqueue({
      type: 'queueDownloads', ids: available.map(t => t.id), name: name?.trim().slice(0, 160), preview: true
    }, {
      separate: c.destination === 'subfolder',
      skipped, pending, missing, duplicates, partial, alternatives,
      tracks: new Map(available.map(t => [t.id, t])),
      publish: ids => {
        task.signal.throwIfAborted()
        if (c.key) {
          const selected = new Set(ids)
          putSongs(available.filter(t => selected.has(t.id)))
        }
      }
    })
  } catch (error) {
    if (task.signal.aborted) return ''
    if (error instanceof Error && error.message === 'Directory limit') return tooMany
    return en ? 'Could not prepare the full directory. Try again.' : '未能完整读取目录，请稍后重试'
  } finally {
    directoryLoad = undefined
    refresh()
  }
}
let downloadRequest = 0
let openedSettings: ReturnType<typeof settingsSnapshot> | undefined
function restoreFoliaConnection() {
  const p = s.prefs
  if (p.foliaAiEndpoint && p.foliaAiModel) {
    try {
      configureFoliaAi({
        endpoint: p.foliaAiEndpoint, model: p.foliaAiModel, enabled: p.foliaAiEnabled,
        provider: p.foliaAiProvider as import('../shared/foliaAi').FoliaAiProvider,
        autoSegmentation: p.foliaAiAutoSegmentation, autoTheme: p.foliaAiAutoTheme, dailyLimit: p.foliaAiDailyLimit
      })
      return
    } catch { /* Incomplete legacy configuration must not keep the previous key alive. */ }
  }
  resetFoliaAi()
  p.foliaAiEnabled = false
}

function foliaAiFailure(error: unknown) {
  const failure: FoliaAiReply = error instanceof FoliaAiError
    ? { ok: false, code: error.code, message: error.message }
    : { ok: false, code: 'network', message: '远程 AI 请求失败' }
  return JSON.stringify(failure)
}
async function command(c: Command, fromDownload = false): Promise<string> {
  if (c.type === 'videoPip') {
    const ok = c.action === 'prepare'
      ? floatingVideo?.prepare(c.id, c.session, c.aspect)
      : floatingVideo?.control(c)
    return ok ? '' : 'Video window unavailable'
  }
  if (c.type==='queueEdit') {
    if (c.version!==undefined && c.version!==s.queueView?.version)
      return s.prefs.language==='en'?'Queue changed. Try again.':'队列已更新，请重新选择'
    if (c.action==='clear' || c.action==='restore') { downloadRequest++; abortProbe(); interrupted=undefined }
    if(c.action==='retry' && c.keys?.includes(s.current) && s.error && c.version===s.queueView?.version) {
      toggle()
      return ''
    }
    const result=queueEdits.edit(s,c,(key,play,time)=>select(key,play,time,{ explicit: !play }))
    refresh()
    return result
  }
  // Resolve relative shortcuts against the latest step even when React is still painting.
  if (c.type === 'uiZoom') c = { type: 'settings', patch: zoomPatch(s.prefs, c.direction) }
  if (c.type === 'volumeStep') {
    const p = s.prefs
    const key = active(s)?.video && p.separateVideoVolume ? 'videoVolume' : 'volume'
    const level = c.miniWheel
      ? miniWheelVolume(p[key], -c.direction, p.miniVolumeStep)
      : stepVolume(p[key], c.direction * 5)
    if (level === undefined) return ''
    c = { type: 'settings', patch: { [key]: level, mute: false } }
  }
  let restoring: typeof openedSettings
  const resetScenes = c.type === 'resetSettingsPage' && c.page === 'themes'
  if (c.type === 'resetSettingsPage') {
    if (openedSettings?.id !== c.id) return 'Settings session expired'
    const { patch, items } = pageReset(c.page, s)
    if (!items.length) return ''
    c = { type: 'settings', patch }
  }
  if (c.type === 'settingsSession') {
    if (c.action === 'open') {
      openedSettings = settingsSnapshot(c.id, s)
      return ''
    }
    if (c.action === 'close') {
      if (openedSettings?.id === c.id) openedSettings = undefined
      return ''
    }
    if (openedSettings?.id !== c.id) return 'Settings session expired'
    restoring = openedSettings
    c = { type: 'settings', patch: changedPreferences(restoring.prefs, s.prefs) }
  }
  if (
    [
      'select',
      'next',
      'previous',
      'play',
      'closeVideo',
      'toggle',
      'cancelProbe',
      'clear',
      'legacy',
      'legacyFolder',
      'playDownload'
    ].includes(c.type)
  )
    downloadRequest++
  const main = windows.get('main')!
  if (c.type === 'playMv' || c.type === 'downloadMv') {
    const song = Object.hasOwn(lib.data, c.id) ? lib.data[c.id] : undefined
    if (!song) return unavailableVideo()
    const play = c.type === 'playMv'
    const controller = new AbortController()
    if (play) {
      abortProbe()
      pendingMedia = controller
      downloadRequest++
    }
    const session = s.session,
      token = downloadRequest
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(9000)])
    try {
      const video = await linkedVideo(song, play ? 'play' : 'download', signal)
      if (play && (controller.signal.aborted || s.session !== session || token !== downloadRequest))
        return ''
      putSongs([video])
      return command(play ? { type: 'play', ids: [video.id], session } : { type: 'download', id: video.id })
    } catch (error) {
      if (controller.signal.aborted || (play && (token !== downloadRequest || session !== s.session)))
        return ''
      const en = s.prefs.language === 'en'
      const reason = mediaIssue(error, en, signal.aborted)
      if (reason) return reason
      if (serviceError(error) === 'format')
        return en ? 'Invalid music video details from the source' : '原站返回的 MV 详情格式或编号不匹配'
      return en ? 'Unable to load music video details' : '无法获取歌曲 MV 详情'
    } finally {
      if (pendingMedia === controller) pendingMedia = undefined
    }
  }
  if (c.type === 'playDirectory') return playDirectory(c.key)
  if (c.type === 'downloadDirectory') return downloadDirectory(c)
  if(c.type==='queueDownloads'){
    try{return await downloads.enqueue(c)}finally{refresh()}
  }
  if(c.type==='downloadCenter'){
    try{
      const op=c.operation
      if(op==='offline'||op==='append'||op==='addTo'){
        const session=s.session
        const request=op==='offline'?++downloadRequest:downloadRequest
        const keys=c.jobIds?new Set(c.jobIds):null
        const chosen=s.jobs.filter(j=>(!keys||keys.has(j.id))&&canManage(j,op))
        const paths=new Map<string,string>()
        for(const j of chosen){
          const path=await downloads.completed(j.id)
          if(path)paths.set(path,j.id)
        }
        if(!paths.size)return s.prefs.language==='en'?'No linked media':'没有可播放的关联文件'
        const rows=await scan([...paths.keys()],{...s.prefs,recursive:false,minimum:0},cache)
        const valid=rows.filter(t=>t.path&&paths.has(t.path)&&lib.published[paths.get(t.path)!]===t.path)
        if(!valid.length||op==='offline'&&(session!==s.session||request!==downloadRequest))return ''
        const audio=valid.filter(t=>!t.video)
        const media=op==='offline'&&audio.length?audio:valid
        lib.add(media)
        const ids=media.map(t=>t.id)
        if(op==='addTo'){
          if(!s.lists.some(l=>l.id!=='local'&&l.id===c.target))return ''
          return command({type:'addTo',ids,list:c.target},true)
        }
        if(op==='append')return command({type:'append',ids},true)
        return command({type:'play',ids,session})
      }
      return await downloads.operations(c)
    }catch(error){
      return (error as NodeJS.ErrnoException)?.code==='EEXIST'
        ?s.prefs.language==='en'?'Choose a new file name':'文件已存在，请选择新文件名'
        :s.prefs.language==='en'?'Check file format and permissions':'操作失败，请检查文件格式和读写权限'
    }finally{refresh()}
  }
  if (c.type === 'manageJobs' || c.type === 'clearJobs' || c.type === 'retryJobs') {
    const action = c.type === 'manageJobs' ? c.action : c.type === 'clearJobs' ? 'remove' : 'retry'
    const ids = c.type === 'manageJobs' && c.jobIds ? new Set(c.jobIds) : undefined
    const selected = s.jobs.filter((j) => (!ids || ids.has(j.id)) && acceptsJob(j, action))
    if (!selected.length) return ''
    if (action === 'remove') {
      const message = await downloads.remove(selected)
      refresh()
      return message
    }
    if (!ids || selected.length > 1) {
      const en = s.prefs.language === 'en'
      const cancel = action === 'cancel'
      const label = cancel ? (en ? 'Cancel downloads' : '取消下载') : (en ? 'Retry' : '重试')
      const answer = await ask({
        kind: action,
        title: en ? (cancel ? 'Cancel ' : 'Retry ') + selected.length + ' downloads?' :
          (cancel ? '取消 ' : '重试 ') + selected.length + ' 个下载任务？',
        description: cancel
          ? en ? 'You can download these items again later.' : '停止所选任务，之后可以重新下载。'
          : en ? 'Restart interrupted and failed downloads.' : '重新下载已中断或失败的任务。',
        items: selected.map((j) => ({ title: j.title })),
        danger: cancel,
        cancel: cancel ? (en ? 'Keep downloading' : '继续下载') : undefined,
        confirm: label
      })
      if (answer !== 'confirm') return ''
    }
    if(action==='cancel') downloads.hold(selected,true)
    else downloads.batch(action, selected)
    refresh()
    return ''
  }
  if (c.type === 'recycle') {
    const message = await recycle(lib, c.ids)
    refresh()
    return message
  }
  if (c.type === 'localDisplay') {
    const message=await setLocalDisplay(lib,c,cache,bytes=>{
      const {width,height}=nativeImage.createFromBuffer(bytes).getSize()
      return width>0&&height>0&&width*height<=32000000
    })
    refresh()
    return message
  }
  if (c.type === 'tags') {
    const playing = active(s)?.id
    const before = playing ? lib.data[playing] : undefined
    const message = await editTags(lib, c.ids, c.patch, cache)
    const t = playing ? lib.data[playing] : undefined
    if (
      t?.path &&
      t !== before &&
      active(s)?.id === playing &&
      (c.patch.lyrics !== undefined || t.title !== before?.title || t.artist !== before?.artist)
    )
      loadSongLyrics(t)
    refresh()
    return message
  }
  switch (c.type) {
    case 'favoriteCopy':
    case 'favoritePin':
    case 'favoriteReplay':
    case 'favoriteUndo':
    case 'favoriteSort':
    case 'favoriteRemove':
    case 'favoriteOrder':
      return favorites.act(c)
  }
  if (c.type === 'listEdit') {
    const list = s.lists.find((l) => l.id === c.id)
    if (!list) return ''
    const en = s.prefs.language === 'en'
    const { sort, desc } = s.prefs
    if(list.id==='liked'){
      const updated=editList(list.ids,c,s.tracks,'',false)
      if(!updated)return en?'Favorites changed. Try again.':'收藏已变化，请重新核对'
      const songs=songIds(list.ids,s.tracks)
      if(c.action==='clear')return favorites.remove(songs.map(trackKey),true)
      if(c.action==='remove'){
        const remaining=new Set(updated)
        return favorites.remove(songs.filter(id=>!remaining.has(id)).map(trackKey))
      }
      if(c.action==='move' && !s.favoriteViews?.song?.match(/^(recent|title|artist)$/))
        return favorites.act({type:'favoriteOrder',items:songIds(updated,s.tracks),snapshot:c.snapshot})
      return en?'Use the Favorites toolbar':'请使用收藏工具栏'
    }
    if (c.action === 'clear' || c.action === 'reverse' || c.action === 'dedupe') {
      const verb = {
        clear: en ? 'Clear' : '清空',
        reverse: en ? 'Reverse' : '倒序',
        dedupe: en ? 'Remove duplicates from' : '去重'
      }[c.action]
      const ids = list.ids.slice()
      const answer = await ask({
        kind: 'playlist',
        title: en ? verb + ' this playlist?' : verb + '歌单？',
        description: en ? 'Only this playlist will change. Files on disk are kept.' : '仅调整这份歌单，保留磁盘上的文件和其他歌单。',
        items: [{
          title: list.title,
          badge: ids.length + (en ? ' tracks' : ' 首')
        }],
        danger: c.action === 'clear',
        confirm: c.action === 'dedupe' ? (en ? 'Remove duplicates' : '去重') : verb
      })
      if (answer !== 'confirm') return ''
      if (ids.length !== list.ids.length || ids.some((id, i) => id !== list.ids[i]))
        return en ? 'Playlist changed. Try again.' : '列表已变化，请重试'
    }
    const updated = editList(list.ids, c, s.tracks, sort, desc)
    if (!s.lists.includes(list) || !updated || s.prefs.sort !== sort || s.prefs.desc !== desc)
      return en ? 'Playlist changed. Try again.' : '列表已变化，请重试'
    replaceListIds(list, updated)
    if (c.action === 'reverse' || c.action === 'sort') {
      s.prefs.sort = ''
      s.prefs.desc = false
    }
    refresh()
    return c.action === 'dedupe'
      ? (en ? 'Duplicates removed: ' : '已移除重复项 · ') + (c.snapshot.length - updated.length)
      : ''
  }
  if (c.type === 'refreshTracks') {
    const paths = [...new Set(c.items)].flatMap((id) => (lib.data[id]?.path ? [lib.data[id].path!] : []))
    const tracks = paths.length ? await scan(paths, { ...s.prefs, minimum: 0 }, cache) : []
    lib.add(tracks)
    refresh()
    return (
      (s.prefs.language === 'en' ? 'Tracks refreshed · ' : '已重新读取 · ') +
      tracks.length +
      ' / ' +
      paths.length
    )
  }
  if (c.type === 'history') {
    if (c.action === 'check') return command({type:'checkFiles',list:'history'})
    const result = await historyAction(lib, c, main)
    if (c.action === 'privacy' && privateMode(s)) memoryRecords.clear('lyrics')
    refresh()
    return result
  }
  if ('ids' in c) {
    if (!Array.isArray(c.ids) || !c.ids.every((id) => typeof id === 'string')) throw Error()
    const ids = c.ids.filter((id) => Object.hasOwn(lib.data, id))
    const list = s.lists.find((l) => l.id === c.list)
    if (c.type === 'play' && ids.length) {
      if (c.session !== undefined && c.session !== s.session) return ''
      cancelSkip()
      abortProbe()
      const pos = c.index || 0,
        target = ids[pos] || ids[0],
        video = lib.data[target]?.video
      if (tools.sleep.plan.remainingTracks && isXmLive(lib.data[target]) && !(await allowLive(target))) return ''
      if (video) {
        const ready = await prepareVideo(target)
        if (!ready) return ready === false ? unavailableVideo() : ''
        rememberMusic()
      } else interrupted = undefined
      const selected = chooseQueue(
        s.queue,
        s.current,
        ids,
        pos,
        fromDownload && !video && s.prefs.doubleClick === 'source'
          ? 'insert'
          : c.doubleClick && !video
            ? s.prefs.doubleClick
            : 'source'
      )
      const changed = s.queue.length!==selected.queue.length || s.queue.some((e,i)=>e.key!==selected.queue[i]?.key)
      const replaced = changed && !fromDownload && (!c.doubleClick || s.prefs.doubleClick==='source')
      if(replaced && !video && order.plan.pins.length) {
        const en=s.prefs.language==='en'
        const count=order.plan.pins.length, version=s.queueView?.version, session=s.session
        const answer=await ask({
          kind:'remove',
          title:en?'Replace the queue?':'替换播放队列？',
          description:en?'This replaces '+count+' pending requests. Use Undo queue change to restore them.':'将替换 '+count+' 项手动点播，可用「撤销队列修改」恢复。',
          confirm:en?'Replace and play':'替换并播放'
        })
        if(answer!=='confirm')return ''
        if(version!==s.queueView?.version||session!==s.session)return en?'Queue changed. Try again.':'队列已更新，请重新选择'
      }
      if (changed && s.queue.length && !video) queueEdits.remember(s,'replace')
      if (video || !s.queue.length) queueEdits.invalidate()
      s.queue = selected.queue
      if(replaced || video) order.reset(selected.key)
      else order.choose(selected.key)
      lib.historyBook.finish('changed')
      lib.historyBook.setOrigin(c.origin || list?.title,c.list)
      select(selected.key, true, c.position ?? 0, { explicit: c.position !== undefined, requested: true })
    } else if (c.type === 'append' || c.type === 'insert') {
      if (!ids.length) return ''
      queueEdits.remember(s,c.type)
      const next = entries(ids)
      const i = c.type==='insert' ? s.queue.findIndex(e=>e.key===s.current)+1 : s.queue.length
      s.queue=s.queue.slice(0,i).concat(next,s.queue.slice(i))
      order.schedule(next.map(e=>e.key),c.type==='insert'?'next':'tail')
    } else if (c.type === 'like') {
      return favorites.setTracks(ids,c.value)
    } else if (c.type === 'remove') {
      if (list?.id==='liked') return favorites.setTracks(ids,false)
      if (list) replaceListIds(list, list.ids.filter((x) => !ids.includes(x)))
      if (c.list === 'history') {
        lib.historyBook.remove('hide',ids)
      }
    } else if ((c.type === 'jot' || (c.type === 'addTo' && list?.id === 'scratchpad')) && ids.length) {
      const en = s.prefs.language === 'en'
      const { added, duplicate, rejected } = jotTracks(s.lists, ids, en, c.origin)
      if (added) refresh()
      if (!duplicate && !rejected) return ''
      return [
        en ? 'Added to Listen later · ' + added : '稍后再听新增 ' + added + ' 首',
        duplicate && (en ? 'Duplicates · ' + duplicate : '重复 ' + duplicate + ' 首'),
        rejected && (en ? 'Limit ' + scratchpadLimit + ', skipped ' + rejected : '已达 ' + scratchpadLimit + ' 首上限，未加入 ' + rejected + ' 首')
      ].filter(Boolean).join(' · ')
    } else if (c.type === 'addTo' && list) {
      if(list.id==='liked') return favorites.setTracks(ids,true)
      list.ids = appendUnique(list.ids, ids)
    } else if (c.type === 'unqueue') {
      queueEdits.edit(s,{type:'queueEdit',action:'remove',keys:c.ids},select)
    } else if (c.type === 'reorder') {
      const byKey = new Map(s.queue.map((e) => [e.key, e]))
      if (
        c.ids.length === s.queue.length &&
        new Set(c.ids).size === s.queue.length &&
        c.ids.every((k) => byKey.has(k))
      ) {
        if (c.ids.some((k,i)=>s.queue[i].key!==k)) {
          queueEdits.remember(s,'reorder')
          s.queue = c.ids.map((k) => byKey.get(k)!)
        }
      }
    }
  } else
    switch (c.type) {
      case 'cancelProbe':
        abortProbe()
        return ''
      case 'closeVideo':
        abortProbe()
        finishVideo()
        return ''
      case 'previous':
        return (await move(-1)) || ''
      case 'next':
        return (await move()) || ''
      case 'switchSource':
        return switchSource(c)
      case 'stop': {
        if (!active(s) || active(s)?.video || s.stopping) return ''
        const token = s.session
        if (s.prefs.fadeStop && s.playing) {
          s.stopping = true
          lookup?.abort()
          upgradeTask?.abort()
          refresh()
          await new Promise((resolve) => setTimeout(resolve, s.prefs.stopFadeMs + 20))
          if (token !== s.session || !s.stopping || exiting) return ''
        }
        lib.historyBook.finish('stopped')
        select('')
        break
      }
      case 'toggle':
        toggle()
        return ''
      case 'select':
        if (s.queue.some((e) => e.key === c.id)) {
          const item = s.queue.find(e => e.key === c.id)!
          if (tools.sleep.plan.remainingTracks && isXmLive(lib.data[item.id]) &&
            (!(await allowLive(item.id)) || !s.queue.includes(item))) return ''
          if (s.tracks[s.queue.find((e) => e.key === c.id)!.id]?.video) {
            return (await advanceVideo(c.id, false, true)) || ''
          }
          interrupted = undefined
          order.choose(c.id)
          select(c.id, true, 0, { requested: true })
        }
        break
      case 'importReadings': {
        const pick = await dialog.showOpenDialog(main, {
          properties: ['openFile'],
          filters: [{ name: 'UTF-8', extensions: ['txt'] }]
        })
        const file = pick.filePaths[0]
        if (!file || pick.canceled) return ''
        if (/\.txt$/i.test(file) && (await fs.promises.stat(file)).size <= 16384) {
          const text = (await fs.promises.readFile(file, 'utf8'))
            .replace(/^\uFEFF/, '')
            .replace(/\r\n/g, '\n')
          if (text.trim() && parseReadings(text)) return JSON.stringify({ dictionary: text })
        }
        return s.prefs.language === 'en'
          ? 'Invalid dictionary or more than 4096 characters'
          : '词典格式无效或超过 4096 字符'
      }
      case 'exportReadings': {
        if (!c.dictionary.trim() || !parseReadings(c.dictionary))
          return s.prefs.language === 'en' ? 'Invalid readings' : '读音格式无效'
        const save = await dialog.showSaveDialog(main, {
          defaultPath: 'LightMusic-readings.txt',
          filters: [{ name: 'UTF-8', extensions: ['txt'] }]
        })
        if (save.canceled || !save.filePath) return ''
        if (!/\.txt$/i.test(save.filePath))
          return s.prefs.language === 'en' ? 'Choose a .txt file' : '请选择 .txt 文件'
        await fs.promises.writeFile(save.filePath, c.dictionary, 'utf8')
        return s.prefs.language === 'en' ? 'Dictionary exported' : '词典已导出'
      }
      case 'saveReadings': {
        if ((active(s)?.id ?? '') !== c.track)
          return s.prefs.language === 'en' ? 'Track changed' : '歌曲已切换，请重新编辑'
        if (!parseReadings(c.dictionary) || !parseReadings(c.corrections))
          return s.prefs.language === 'en' ? 'Check the reading format' : '请检查读音格式'
        s.readingDictionary = c.dictionary
        if (c.track) {
          if (c.mode === 'auto' && !c.corrections.trim()) lib.readings.delete(c.track)
          else lib.readings.set(c.track, { mode: c.mode, corrections: c.corrections })
          s.songReadings = lib.readings.get(c.track)
        }
        displayLyrics(s, refresh)
        refresh()
        return ''
      }
      case 'lyricGraphic':
        return c.session === s.session && c.revision === s.lyricGraphic ? lyricGraphic() : ''
      case 'lyricText':
        return c.session === s.session && s.lines.length ? lyricText() : ''
      case 'placeLyric':
        if (c.session !== s.session || !active(s) || !s.lines.length ||
          !placeCurrentLyric(s, refresh, c.revision, c.index, c.ms)) return ''
        lyricRequest?.abort()
        manualLyricSession = s.session
        refresh()
        return 'ok'
      case 'seek': {
        // During ordinary playback the decoder's seeked event immediately
        // ticks all readers. Sending a full state too rebuilds both lyric
        // trees and can arrive before the decoder confirms the new position.
        // Paused windows and external players still need the state snapshot.
        const clockOnly = s.playing && s.startedSession === s.session && !s.stopping && !s.deferred &&
          !s.error && !s.handoff && !mePlayer && !active(s)?.video && !tools.sleep.plan.timer &&
          s.prefs.output === 'browser' && s.prefs.transition === 'normal'
        if (!seekInSession(main, c.session, c.time)) return ''
        if (!clockOnly) break
        lib.later('refresh')
        return ''
      }
      case 'effectProfile': {
        let raw: unknown
        try {
          raw = JSON.parse(c.payload)
        } catch {
          return 'Invalid effect settings'
        }
        const profile = effectProfile(c.mode, raw)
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
      case 'settings': {
        const days = c.patch.historyDays
        if (days && (!s.prefs.historyDays || days < s.prefs.historyDays) && lib.historyBook.hasData) {
          const en = s.prefs.language === 'en'
          const answer = await ask({kind:'remove',danger:true,
            title: en ? 'Shorten history retention?' : '缩短明细保留时间？',
            description: en ? 'Details older than '+days+' days will be permanently removed. Reports and undated records are kept.' : '将永久移除最近 '+days+' 天以前的播放明细，保留听歌报告与无日期的旧记录。',
            confirm: en ? 'Apply' : '确认调整'})
          if(answer !== 'confirm'){refresh();return restoring?'Revert cancelled':''}
        }
        if (c.patch.historyLimit === 0 && s.prefs.historyLimit && lib.listening.hasData) {
          const en = s.prefs.language === 'en'
          const answer = await ask({
            kind: 'remove',
            title: en ? 'Pause listening history?' : '暂停记录播放历史？',
            description: en
              ? 'A limit of zero pauses recording. Existing history and reports are kept.'
              : '上限设为 0 将暂停记录。已有历史和听歌报告会保留。',
            confirm: en ? 'Pause recording' : '暂停记录'
          })
          if (answer !== 'confirm') {
            refresh()
            return restoring ? 'Revert cancelled' : ''
          }
        }
        if (restoring && openedSettings !== restoring) return 'Settings session expired'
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
        const previousSize = s.prefs.windowSize
        const { diskCache, memoryReplay } = s.prefs
        const prior = { enabled: s.prefs.foliaRandom, style: oldStyle, config: s.prefs.foliaDisplay.director }
        update(s.prefs, c.patch)
        if ('style' in c.patch || 'foliaRandom' in c.patch || 'foliaDisplay' in c.patch || 'historyPrivate' in c.patch)
          styleDirector.changed(s.prefs, lib.data[active(s)?.id ?? ''], s.session, privateMode(s) || !!s.privateTrack, prior, 'style' in c.patch)
        if (Object.keys(c.patch).some(key => key.startsWith('foliaAi'))) restoreFoliaConnection()
        if ('language' in c.patch || 'languageSystem' in c.patch) systemLanguage()
        if ('miniClickThrough' in c.patch || 'miniSkipTaskbar' in c.patch) applyMiniInteraction()
        if (('lyricMemory' in c.patch || 'historyPrivate' in c.patch) && (!s.prefs.lyricMemory || privateMode(s)))
          memoryRecords.clear('lyrics')
        if ('pipLock' in c.patch || 'rememberPip' in c.patch || 'pipSnap' in c.patch)
          floatingVideo?.settings()
        mixInstaller.ensureNeural(s.prefs, s.mixFiles)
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
        if (Object.keys(c.patch).some((key) => Object.hasOwn(desktopDefaults, key))) desktopSettings.sync()
        if (audioQuality !== preferredAudio(s.prefs)) audioCache.forgetDowngrades()
        if (diskCache && !s.prefs.diskCache) audioCache.clear()
        else if (memoryReplay !== s.prefs.memoryReplay || diskCache !== s.prefs.diskCache) audioCache.clearMemory()
        if ('streamCacheLimit' in c.patch || 'cacheLimit' in c.patch)
          audioCache.setLimit(streamLimit(s.prefs))
        if ('cacheLimit' in c.patch || 'cachePolicy' in c.patch) {
          if (s.prefs.cachePolicy === 'trim') trimCache(cache, s.prefs.cacheLimit, active(s)?.id)
        }
        if (!s.nativeOutput) s.prefs.output = 'browser'
        if (s.prefs.windowSize !== previousSize) {
          const main = windows.get('main')
          if (main && !main.isDestroyed() && !desktopSettings.isFullscreen(main)) {
            if (desktopSettings.isMaximized(main)) desktopSettings.unmaximize(main)
            const current = main.getNormalBounds()
            const area = screen.getDisplayMatching(current).workArea
            mainRecovery?.manual()
            main.setBounds(mainBounds(s.prefs.windowSize, area, current))
            mainRecovery?.remember()
            lib.bounds.main = main.getNormalBounds()
          }
        }
        if (
          ['miniEdge', 'miniPosition', 'miniWidth', 'miniHide', 'miniHideDelay', 'miniPeekSize', 'miniQueueRows']
            .some((key) => Object.hasOwn(c.patch, key))
        )
          miniDock?.reset()
        if (!s.prefs.skipFailed) cancelSkip()
        if (s.prefs.style !== oldStyle)
          s.styleRecent = [s.prefs.style, ...s.styleRecent.filter((x) => x !== s.prefs.style)].slice(0, 4)
        if ('searchLimit' in c.patch || 'historyLimit' in c.patch) lib.limitHistory()
        if (Object.keys(c.patch).some(k=>k.startsWith('history'))) lib.historyBook.policy()
        if ('shadow' in c.patch)
          for (const [role, w] of windows) w.setHasShadow(role !== 'desktop' && s.prefs.shadow)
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
        if ('material' in c.patch || 'playerMaterial' in c.patch) material()
        if ('language' in c.patch || 'languageSystem' in c.patch) trayActions()
        if (resetScenes) s.scenes = {}
        if (s.scenes.home && ('blur' in c.patch || 'shade' in c.patch)) {
          if ('blur' in c.patch) s.scenes.home.blur = s.prefs.blur
          if ('shade' in c.patch) s.scenes.home.shade = s.prefs.shade
        }
        if (restoring) {
          s.scenes = structuredClone(restoring.scenes)
          s.wallpaper = restoring.wallpaper
        }
        if (previousProxy !== s.prefs.proxy) {
          proxy(s.prefs.proxy)
          invalidateRequests()
          summaryCache.clear()
          browseCache.clear()
          clearWebsiteChannels()
          for (const id of installedSources) sourceAdapter(id)?.clearCatalogue?.()
        }
        if (
          'script' in c.patch ||
          'romaji' in c.patch ||
          'furigana' in c.patch ||
          'traditionalLyric' in c.patch
        )
          displayLyrics(s, refresh)
        if ('recursive' in c.patch || 'minimum' in c.patch) localLibrary?.sync()
        if (matchFields.some(field => field in c.patch)) localLibrary?.fill.stop()
        if (['onlineLyrics','localLyricsPriority','lyricPreference','crossLyrics','preferredLyrics','keepWordLyrics','excludedLyrics'].some(k=>k in c.patch)) {
          const current = lib.data[active(s)?.id ?? '']
          const rematch = current?.path
            ? ['onlineLyrics','localLyricsPriority','lyricPreference','preferredLyrics']
            : ['crossLyrics','preferredLyrics','keepWordLyrics','excludedLyrics']
          if (current && (current.path || !current.video) && rematch.some(k=>k in c.patch))
            loadSongLyrics(current, true)
        }
        if (c.patch.theme) applyTheme(s.prefs.theme)
        if ('concurrency' in c.patch) downloads.pump()
        if (!mePlayer && audioQuality !== preferredAudio(s.prefs) && active(s)?.source && !active(s)?.video) {
          // Reopen the same recording, including any manually selected replacement.
          cancelSourceMenu()
          cancelSkip()
          lookup?.abort()
          sink.stop()
          s.outputInfo = ''
          s.handoff = undefined
          playbackLevel = undefined
          s.actualQuality = undefined
          s.embeddedSource = undefined
          s.lxPlayback = undefined
          s.stopping = false
          s.pcmSession = undefined
          styleDirector.reopen(++s.session)
          s.deferred = !s.playing
        }
        if (c.patch.autoSwitch === false && failureTask && !failureTask.signal.aborted) {
          failureTask.abort()
          if (s.playing && !s.stopping)
            finishAudioFailure(currentMediaError() || (s.prefs.language === 'en' ? 'Track unavailable' : '当前曲目播放失败'))
        }
        if (autoUpgrade !== s.prefs.autoUpgrade) {
          upgradeTask?.abort()
          checkedSession = -1
          checkPlaybackQuality()
        }
        const inStream = active(s)?.source === 'BI' && s.biliDelivery?.transport === 'DASH' &&
          dashTier(s.biliDelivery.available, s.prefs.mvQuality) != null
        if (quality !== s.prefs.mvQuality && active(s)?.video && active(s)?.source && !inStream) {
          select(s.current, s.playing, s.time)
          // Explicit quality changes must reload the paused video to preserve its frame.
          s.deferred = false
        }
        if (
          ['lock', 'deskTop', 'deskMode', 'deskSize', 'deskTitle', 'deskAlign'].some(
            (key) => key in c.patch
          )
        )
          desktopDock?.sync()
        setFloatingPin(windows.get('mini'), s.prefs.miniTop)
        if ('mainTop' in c.patch) desktopSettings.sync()
        break
      }
      case 'undo':
      case 'reverse':
      case 'clear':
      case 'dedupe': {
        if(c.type==='clear') interrupted=undefined
        const result=queueEdits.edit(s,{type:'queueEdit',action:c.type},select)
        if(result)return result
        break
      }
      case 'clearHistory': {
        const old = new Set(s.history)
        const revision = s.historyAccountRevision
        if (!(await confirmClear(s.prefs.language === 'en' ? 'play history' : '播放历史', old.size,
          lib.listening.hasData || lib.historyBook.hasData, lib.historyBook.hasOtherAccounts))) return ''
        if (revision !== s.historyAccountRevision) return s.prefs.language === 'en'
          ? 'Account changed. Review history again.' : '账号已切换，请重新核对播放历史。'
        lib.historyBook.clear()
        break
      }
      case 'forgetSearch':
        if (!isLookup(c.kind)) return ''
        if(c.kind==='music')s.searches=s.searches.filter(x=>x!==c.term)
        else s.catalogSearches[c.kind]=(s.catalogSearches[c.kind]||[]).filter(x=>x!==c.term)
        break
      case 'clearSection': {
        if (!sections.includes(c.id)) return ''
        const old = new Set(s.catalogSearches[c.id])
        const labels: Record<string, [string, string]> = {
          playlist: ['歌单', 'playlist'], artist: ['歌手', 'artist'], album: ['专辑', 'album'],
          radio: ['电台', 'radio'], user: ['用户', 'user'], mv: ['MV', 'MV'],
          lyricSearch: ['歌词', 'lyric'], programSearch: ['节目', 'show']
        }
        const name = labels[c.id]
        if (!name || !(await confirmClear(s.prefs.language === 'en'
          ? name[1] + ' search history' : name[0] + '搜索历史', old.size))) return ''
        s.catalogSearches[c.id] = (s.catalogSearches[c.id] || []).filter((q) => !old.has(q))
        break
      }
      case 'rememberSource':
        if (!s.prefs.rememberSources || browsePaused(s)) return ''
        if (
          ['music', 'discover', ...sections].includes(c.id) &&
          c.name &&
          (c.name === 'ALL' || sourceManifest(c.name))
        )
          s.sourceMemory[c.id] = c.name
        break
      case 'starStyle':
        if (catalog.styles.some((t) => t.id === c.id))
          s.styleStars = s.styleStars.includes(c.id)
            ? s.styleStars.filter((v) => v !== c.id)
            : [c.id, ...s.styleStars]
        break
      case 'clearSearch': {
        const old = new Set(s.searches)
        if (!(await confirmClear(s.prefs.language === 'en' ? 'song search history' : '歌曲搜索历史', old.size))) return ''
        s.searches = s.searches.filter((q) => !old.has(q))
        break
      }
      case 'saveImage': {
        const url = new URL(c.src)
        const key = decodeURIComponent(url.pathname.slice(1))
        if (!key || /[\/\\\0]/.test(key) || key === '.' || key === '..') return ''
        if (url.host === 'art' && !registeredCover(key) && !avatars.has(key) && !galleryArt.has(key))
          return s.prefs.language === 'en' ? 'Image expired' : '图片已失效'
        // Match the viewer's full-resolution lookup and its original-size fallback.
        if (url.host === 'art') url.search = '?large'
        const response = await net.fetch(url.href, { signal: AbortSignal.timeout(15000) })
        const bytes = await boundedBytes(response, 32 * 1024 * 1024)
        // Electron nativeImage cannot decode all browser image formats.
        // Preserve animated sources, and never infer an extension from the URL.
        const ext = /^GIF8[79]a$/.test(bytes.toString('latin1', 0, 6)) && bytes.length >= 14
          ? 'gif'
          : rasterMime(bytes) === 'image/webp'
            ? 'webp'
            : /^ftyp(avi[fs])$/.test(bytes.toString('latin1', 4, 12))
              ? 'avif'
              : 'png'
        let output: Uint8Array = bytes
        if (ext === 'png') {
          const img = nativeImage.createFromBuffer(bytes)
          if (img.isEmpty() || img.getSize().height * img.getSize().width > 35000000) throw Error('image')
          output = img.toPNG()
        }
        const name = ext.toUpperCase()
        const result = await dialog.showSaveDialog(main, {
          defaultPath: 'LightMusic.' + ext,
          filters: [{ name, extensions: [ext] }]
        })
        if (result.canceled || !result.filePath) return ''
        if (extname(result.filePath).toLowerCase() !== '.' + ext)
          return s.prefs.language === 'en' ? 'Choose a ' + name + ' file' : '请选择 ' + name + ' 文件'
        await fs.promises.writeFile(result.filePath, output)
        return s.prefs.language === 'en' ? 'Image saved' : '图片已保存'
      }
      case 'clearBrowsing':
        if (c.scope === 'all' || c.scope === 'navigation') delete s.navigation
        if (c.scope === 'all' || c.scope === 'sources') {
          s.sourceMemory = {}
          if (s.navigation) delete s.navigation.section
        }
        if (c.scope === 'favorites' && s.navigation) s.navigation.favorite = 'song'
        lib.later()
        refresh()
        return ''
      case 'libraryPage': {
        if (s.prefs.rememberLibraryPage && !browsePaused(s)) {
          const nav = libraryPage(c.navigation, s.lists)
          if (nav) {
            s.navigation = nav
            lib.later()
          }
        }
        return ''
      }
      case 'motto': {
        if (!s.prefs.showMotto) return ''
        try {
          const response = await fetch('https://v1.hitokoto.cn/?encode=json&lang=cn&c=d&c=i', {
            signal: AbortSignal.timeout(5000),
            redirect: 'error',
            credentials: 'omit'
          })
          const row = JSON.parse((await boundedBytes(response, 16384)).toString())
          const clean = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 240) : '')
          const quote = clean(row.hitokoto),
            author = clean(row.from_who),
            title = clean(row.from)
          return quote
            ? [
                quote,
                [author, title && title !== author ? '《' + title.replace(/[《》]/g, '') + '》' : ''].join(
                  ''
                )
              ]
                .filter(Boolean)
                .join('  ·  ')
            : ''
        } catch {
          return ''
        }
      }
      case 'musicChapters': {
        const file=lib.data[c.id]
        if(!file?.path||!s.lists.find(l=>l.id==='local')?.ids.includes(c.id))return '[]'
        return JSON.stringify(file.chapters?.slice(0,5000).map(({label,time})=>({label,time}))??[])
      }
      case 'playlistSync':
        return playlistSync.run(c,lib, key => entities.get(key) ?? s.favorites.find(t => entityKey(t) === key),
          tracks => putSongs(tracks), refresh)
      case 'playlistFile':
        return exchangePlaylist(c, main, lib, favorites, refresh)
      case 'musicSnapshot': {
        const en=s.prefs.language==='en'
        const members=new Set(s.lists.find(l=>l.id==='local')?.ids)
        if(!c.items.every(id=>members.has(id)&&lib.data[id]?.path))
          return en?'Local library changed. Refresh the results.':'曲库有变动，请重新查看结果'
        if(c.action==='playlist'){
          s.lists.push({id:crypto.randomUUID(),title:c.name,ids:c.items,kind:'local'})
          refresh()
          return en?'Playlist created':'已创建普通歌单'
        }
        const rows=c.items.map(id=>lib.data[id])
        if(rows.some(t=>/[\r\n]/.test(t.path!)))return en?'Unsupported path':'文件路径包含换行，无法导出'
        const save=await dialog.showSaveDialog(main,{
          defaultPath:'LightMusic.m3u8',filters:[{name:'UTF-8 playlist',extensions:['m3u8']}]
        })
        if(save.canceled||!save.filePath)return ''
        if(extname(save.filePath).toLowerCase()!=='.m3u8')return en?'Use .m3u8':'请选择 .m3u8 文件'
        const content=rows.map(t=>'#EXTINF:'+Math.round(t.duration)+','+[t.artist,t.title].filter(Boolean).join(' - ').replace(/[\r\n]/g,' ')+'\n'+t.path).join('\n')
        try{
          await fs.promises.writeFile(save.filePath,'#EXTM3U\n'+content+'\n',{flag:'wx',mode:0o600})
          return en?'Playlist exported':'已导出歌单'
        }catch{return en?'Choose a new writable file':'请使用未占用的新文件名，并检查写入权限'}
      }
      case 'musicCare':
        return musicCare.command(c,lib,localLibrary,refresh)
      case 'musicImport': {
        const before = lib.catalogs
        return musicImport.command(c,main,lib,cache,()=>{
          if(before!==lib.catalogs)localLibrary.sync()
          refresh()
        })
      }
      case 'librarySettings':
      case 'catalogDefaults':
      case 'catalogFile':
      case 'catalogRules':
      case 'catalogIgnore':
      case 'catalogWatch':
        return localLibrary.command(c, main)
      case 'catalogRoots': {
        const before = lib.catalogs
        const msg = await manageCatalogs(lib, main, cache, c.action, c.id)
        if (lib.catalogs !== before) localLibrary.sync()
        refresh()
        return msg
      }
      case 'files':
      case 'folder':
        return importFiles(await pickMusic(c.type), c.list)
      case 'legacyFolder':
      case 'legacy': {
        const result = await lib.import(c.type === 'legacyFolder')
        if (typeof result === 'string') return result
        const imported = result.importedLists.find((list) => list.ids.some((id) => guideCandidate(s.tracks[id])))
        s.lastMigration = {
          revision: (s.lastMigration?.revision ?? 0) + 1,
          list: imported?.id,
          target: imported && firstCandidate(imported.ids.map((id) => s.tracks[id]))?.id
        }
        favorites.reset()
        localLibrary.fill.stop()
        localLibrary.sync()
        restoreCovers()
        systemLanguage()
        applyMiniInteraction()
        material()
        if (result.packed) {
          audioCache.setLimit(streamLimit(s.prefs))
          if (!s.prefs.diskCache) audioCache.clear()
          else audioCache.clearMemory()
          proxy(s.prefs.proxy)
          interrupted = undefined
          if (s.desktop) show('desktop')
          else windows.get('desktop')?.hide()
          desktopDock?.restore()
          desktopDock?.sync()
          desktopSettings.sync()
          trayActions()
          for (const [role, w] of windows)
            if (role === 'mini') {
              setFloatingPin(w, s.prefs.miniTop)
              miniDock?.reset(fit('mini'))
            }
          queueEdits.reset(s)
          select(s.current, false, s.time)
        }
        refresh()
        return result.message
      }
      case 'foliaSync':
        return syncThemeLibrary(main,s,lib.data,c.action,connections,refresh)
      case 'graphicsAdapter':
        return process.platform === 'win32' ? graphicsAdapter.get() : ''
      case 'transferPrefs':
        return transferPreferences(main,s.prefs,c,patch=>command({type:'settings',patch}))
      case 'exportDisplay':
      case 'importDisplay': {
        const en = s.prefs.language === 'en'
        const filters = [{ name: 'LightMusic Display', extensions: ['json'] }]
        if (c.type === 'exportDisplay') {
          const save = await dialog.showSaveDialog(main, { defaultPath: 'LightMusic-display.json', filters })
          if (save.canceled || !save.filePath) return ''
          await fs.promises.writeFile(save.filePath, exportDisplay(s.prefs), { mode: 0o600 })
          return en ? 'Display preferences saved.' : '已保存显示偏好。'
        }
        const pick = await dialog.showOpenDialog(main, { properties: ['openFile'], filters })
        if (pick.canceled || !pick.filePaths[0]) return ''
        let changes
        try {
          changes = displayChanges(await readDisplay(pick.filePaths[0]), s.prefs)
        } catch {
          return en ? 'Choose a valid LightMusic display preferences JSON file (up to 4 MiB).'
            : '请选择有效的轻音显示偏好 JSON 文件，最大 4 MiB。'
        }
        const { patch, counts } = changes
        if (!Object.keys(patch).length) return en ? 'Your display preferences already match.' : '显示偏好没有变化。'
        const answer = await ask({
          kind: 'settings',
          title: en ? 'Apply display preferences?' : '应用显示偏好？',
          description: en
            ? `Changes to appearance · ${counts.appearance}, lyrics · ${counts.lyrics}, spectrum · ${counts.spectrum}. Your library, accounts and audio output will stay the same. Use Revert before closing Settings to undo.`
            : `将更改外观 ${counts.appearance} 项、歌词 ${counts.lyrics} 项、频谱 ${counts.spectrum} 项。保留曲库、账号与音频输出。关闭设置前可用「还原设置」撤销。`,
          confirm: en ? 'Apply' : '应用'
        })
        if (answer !== 'confirm') return ''
        await command({ type: 'settings', patch })
        return en ? 'Display preferences applied.' : '已应用显示偏好。'
      }
      case 'backup':
        if (!(await lib.export())) return ''
        return s.prefs.language === 'en' ? 'Playlist backup saved.' : '已保存列表备份。'
      case 'pipewireProbe': {
        const current = () => c.session === s.session && s.playing && !s.stopping
        const reading = current() ? await pipewire() : null
        return JSON.stringify(reading && current() ? reading : { status: 'stale' })
      }
      case 'streamMetrics':
        return JSON.stringify({ ...audioCache.metrics(), outputOpenings: sink.openings, outputReopens: sink.reopens })
      case 'chooseCacheFolder':
      case 'defaultCacheFolder':
      case 'cacheLocation': {
        if (c.type === 'chooseCacheFolder') {
          const result = await dialog.showOpenDialog(main, {
            properties: ['openDirectory', 'createDirectory']
          })
          if (!result.canceled && result.filePaths[0]) location.choose(result.filePaths[0])
        } else if (c.type === 'defaultCacheFolder') location.choose('')
        return JSON.stringify(location.info())
      }
      case 'mixFile': {
        if (c.action === 'get') {
          void mixInstaller.install(s.prefs, s.prefs.mixMirror, c.model)
          return ''
        }
        const dir = mixInstaller.dir
        const en = s.prefs.language === 'en'
        const bank = (c.model === 0 && !s.mixFiles?.[5]) || (c.model === 5 && !s.mixFiles?.[0])
        const name = ['Beat This!', 'S-KEY', 'MDX-Net', '', 'HTDemucs', 'Beat This! · MNN'][c.model] +
          (bank ? ' + mel-filterbank.bin' : '')
        const answer = await ask({
          kind: 'trash',
          danger: true,
          title: en ? 'Move AutoMix model to trash?' : '将 AutoMix 模型移至回收站？',
          description: en
            ? 'To use this model again, restore its files or download it again.'
            : '再次使用前，需要恢复模型文件或重新下载。',
          items: [{ title: name, detail: dir }],
          confirm: en ? 'Move to trash' : '移至回收站'
        })
        if (answer !== 'confirm') return ''
        if (!(await mixInstaller.remove(c.model, dir, path => shell.trashItem(path)))) return 'error'
        if (c.model === 4 && s.prefs.mixNeuralAuto) {
          s.prefs.mixNeuralAuto = false
          lib.later()
        }
        autoMix.invalidate()
        syncAutoMix()
        return ''
      }
      case 'mixModels':
        if (c.action === 'choose' || c.action === 'default' || c.action === 'copy') {
          const folder =
            c.action === 'default'
              ? ''
              : (await dialog.showOpenDialog(main, { properties: ['openDirectory', 'createDirectory'] }))
                  .filePaths[0]
          if (folder === undefined) return ''
          const originals = c.action === 'copy' ? await mixInstaller.present() : []
          if (!(await mixInstaller.choose(folder).catch(() => false))) return 'error'
          s.mixFolder = mixInstaller.name
          if (originals.length) void mixInstaller.importFiles(originals)
          autoMix.invalidate()
          syncAutoMix()
          broadcast('state', s)
        } else if (c.action === 'cancel') mixInstaller.cancel()
        else if (c.action === 'import') {
          const picked = await dialog.showOpenDialog(main, {
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: 'AutoMix', extensions: ['onnx', 'bin'] }]
          })
          if (!picked.canceled) void mixInstaller.importFiles(picked.filePaths)
        } else void mixInstaller.install(s.prefs, c.action === 'download' ? s.prefs.mixMirror : c.action === 'mirror')
        return ''
      case 'openMixModels': {
        const dir = mixInstaller.dir
        await fs.promises.mkdir(dir, { recursive: true })
        return (await shell.openPath(dir)) ? 'error' : ''
      }
      case 'openCacheFolder':
        return (await shell.openPath(cache)) ? 'error' : ''
      case 'clearMemoryRecords': {
        if(cleaningStorage)return 'busy'
        const provider=c.kind==='source'?installedSources.find(id=>id===c.source):undefined
        if(c.kind==='source'&&!provider)return 'invalid'
        const en=s.prefs.language==='en'
        const label=provider?memorySourceName(provider):c.kind==='mix'?'AutoMix':c.kind==='lyrics'?(en?'Lyrics':'在线歌词'):(en?'Playlists':'在线歌单')
        cleaningStorage=true
        try{
          if(await ask({
            kind:'settings',
            title:en?'Clear '+label+' cache?':'清理'+label+'缓存？',
            description:en?'Only temporary records in memory will be cleared. Playback, sign-ins, playlists and downloaded files stay intact.':'仅清理内存中的临时记录。保留播放状态、登录信息、个人歌单和已下载的文件。',
            confirm:en?'Clear':'清理'
          })!=='confirm')return ''
          if (c.kind === 'playlists' || c.kind === 'source') invalidateRequests()
          const records=c.kind==='mix'?autoMix.scanRecords(true):memoryRecords.clear(c.kind,provider)
          return JSON.stringify({records})
        }finally{cleaningStorage=false}
      }
      case 'storageReport': {
        const [media, web, copies] = await Promise.all([
          inspectMedia(cache, cacheProtection()).catch(() => null),
          main.webContents.session.getCacheSize().catch(() => null),
          libraryCopies(profile)
        ])
        return JSON.stringify({
          media, web, copies, replayBytes: audioCache.memoryBytes(), checked: Date.now(), queries: queryCounts(),
          memory: memoryRecords.report(installedSources.map(source=>({source,active:!!sourceAdapter(source)})),autoMix.scanRecords()),
          analysis: analysisRecords(lib.data, s, active(s)?.id)
        } satisfies StorageReport)
      }
      case 'clearStorage': {
        if (cleaningStorage) return 'busy'
        cleaningStorage = true
        try {
          const { scope } = c
          const en = s.prefs.language === 'en'
          const label = storageLabels[scope][en ? 1 : 0]
          const answer = await ask({
            kind: 'settings',
            title: en ? 'Clear ' + label.toLowerCase() + '?' : '清理' + label + '？',
            description: scope === 'analysis'
              ? (en ? 'Remove unused track and album measurements. Keep playing tracks, applied loudness targets, markers and tags.'
                : '删除未使用的单曲与专辑分析。保留当前曲目、已应用响度目标的分析、标记和原始标签。')
              : scope === 'all'
                ? (en ? 'Clear eligible audio, unused artwork, web resources and cached queries. Keep music, downloads, analysis, history and backups.'
                  : '清理可释放的转码和在线音频、闲置封面、网络资源和查询结果。保留原曲、下载、音频分析、历史及备份。')
                : (en ? 'Only this category will be cleared. Music, downloads, history and backups are kept.'
                  : '仅清理这一类缓存。保留原曲、下载文件、历史和备份。'),
            confirm: en ? 'Clear' : '清理'
          })
          if (answer !== 'confirm') return ''
          const result: CleanupResult = { bytes: 0, files: 0, records: 0, failed: 0, web: false }
          if (scope === 'analysis') {
            result.records = analysisRecords(lib.data, s, active(s)?.id, true).removable
            if (result.records) refresh()
          }
          if (scope === 'queries' || scope === 'all') result.records = clearQueries()
          if (scope === 'all') result.records += memoryRecords.clear('lyrics')
          if (scope === 'all' || scope === 'pcm' || scope === 'images' || scope === 'streams') {
            try {
              if (scope === 'all' || scope === 'streams') result.bytes += audioCache.clearMemory()
              await inspectMedia(cache, cacheProtection(), { scope, result })
            } catch {
              result.failed++
            }
          }
          if (scope === 'web' || scope === 'all') {
            try {
              await main.webContents.session.clearCache()
              result.web = true
            } catch {
              result.failed++
            }
          }
          return JSON.stringify(result)
        } finally {
          cleaningStorage = false
        }
      }
      case 'cacheUsage':
        return JSON.stringify(await cacheUsage(cache))
      case 'clearCache': {
        const en = s.prefs.language === 'en'
        const answer = await ask({
          kind: 'settings',
          title: en ? 'Clear cache?' : '清理缓存？',
          description: en ? 'Remove cached transcodes, online audio and search results. Downloads and original files are kept.'
            : '将清理转码、在线音频和查询缓存，保留下载文件和本地原文件。',
          confirm: en ? 'Clear cache' : '清理缓存'
        })
        if (answer !== 'confirm') return ''
        clearQueries()
        const freed = audioCache.clear() + trimCache(cache, 0, active(s)?.id)
        return (s.prefs.language === 'en' ? 'Cleared ' : '已清理 ') + (freed / 1048576).toFixed(1) + ' MiB'
      }
      case 'searchWebsite': {
        const target = c.source === 'HK'
          ? 'https://haokan.baidu.com/web/search/page?query='
          : 'https://www.yinyuetai.com/search/?keyword='
        await shell.openExternal(target + encodeURIComponent(c.term))
        return ''
      }
      case 'updateLink':
        await shell.openExternal(c.url)
        return ''
      case 'aboutLink': {
        const project = projectUrl
        const links = {
          project,
          issues: project + '/issues',
          java: 'https://github.com/AffectionParadise/LightMusic',
          license: project + '/blob/main/LICENSE',
          notices: project + '/blob/main/resources/legal/NOTICE.md',
          guide: project + '/blob/main/' + (s.prefs.language === 'en' ? 'README.en.md' : 'README.md')
        }
        await shell.openExternal(links[c.target])
        return ''
      }
      case 'fontList':
        return JSON.stringify(await fontList(profile))
      case 'fontSystem':
        return JSON.stringify(await installedFamilies())
      case 'fontImport':
        return JSON.stringify(await importFonts(main, profile, s.prefs.language === 'en'))
      case 'fontDelete': {
        await removeFont(profile, c.id)
        if (s.prefs.uiFont === 'file:' + c.id) s.prefs.uiFont = 'system'
        if (s.prefs.lyricFont === 'file:' + c.id) s.prefs.lyricFont = 'inherit'
        break
      }
      case 'lxExport':
        return configureLx(c, main, profile, s)
      case 'lxVerify':
      case 'lxSelect':
      case 'lxDelete':
      case 'lxImportUrl':
      case 'lxImport':
      case 'lxRemove':
      case 'lxToggle': {
        const before = s.lxSources?.find((x) => x.enabled)?.id
        const message = await configureLx(c, main, profile, s)
        const after = s.lxSources?.find((x) => x.enabled)?.id
        if (before !== after) {
          audioCache.clear()
          const track = active(s)
          if (s.current && track?.source && !lib.data[track.id]?.path && !track.video)
            select(s.current, s.playing, s.time)
        }
        refresh()
        return message
      }
      case 'openLyrics': {
        const session = s.session
        if (!active(s)) return ''
        const pick = await dialog.showOpenDialog(main, {
          properties: ['openFile'],
          filters: [{ name: 'Lyrics', extensions: [...new Set([...songFileExtensions, ...readableLyrics])] }]
        })
        if (!pick.filePaths[0] || session !== s.session) return ''
        const data = await readLyrics(pick.filePaths[0], undefined, s.tools?.notes, active(s)?.title).catch(() => null)
        if (session !== s.session) return ''
        if (!data) return s.prefs.language === 'en' ? 'Cannot read this lyrics file' : '无法读取此歌词文件'
        lyricRequest?.abort()
        manualLyricSession = session
        s.lyricLookup = s.lyricProvider = undefined
        displayLyrics(s, refresh, data)
        refresh()
        return ''
      }
      case 'home':
        return home.run(
          c,
          main,
          lib.data,
          () => {
            s.home = home.view
            refresh()
          },
          addHomeRecording,
          s.prefs.language === 'en',
          (id, time) => {
            if (active(s)?.id === id) seekInSession(main, s.session, time)
          }
        )
      case 'fmRecord': {
        if (!c.id) {
          fmRecorder.stop()
          return ''
        }
        const track = Object.values(lib.data).find(t=>t?.source==='XM' && t.remote?.id===c.id && !t.path && !t.video)
        const en = s.prefs.language === 'en'
        if (!track) return en ? 'Open the station first' : '请先打开电台'
        try {
          await fmRecorder.start(main,c.id,track.title,en)
          return ''
        } catch {
          return en ? 'Choose a new AAC file' : '请选择新的 AAC 文件'
        }
      }
      case 'podcast': {
        let added=false
        const en=s.prefs.language==='en'
        try{
          await podcasts.run(c.action,c.id,()=>{
            s.podcasts=podcasts.view()
            refresh()
          },async(path,title,artist,signal,sha256)=>{
            const [track]=await scan([path],{...s.prefs,minimum:0,recursive:false},cache)
            signal.throwIfAborted()
            const list=s.lists.find(l=>l.id==='local')
            if(!track||!list||!(track.duration>0))throw Error('Invalid episode')
            track.episodeReceipt=sha256?{sha256}:lib.data[track.id]?.episodeReceipt
            track.title=title
            track.artist=artist
            track.album=artist
            lib.add([track])
            list.ids=appendUnique(list.ids,[track.id])
            added=true
          })
          return added?(en?'Added to local music':'已下载到本地音乐'):''
        }catch(err){
          return podcastFailure(c.action, err, en)
        }
      }
      case 'updateAction':
        if (c.action === 'history') return updateHistory()
        if (c.action === 'closeHistory') closeUpdateHistory()
        if (c.action === 'cancel') cancelUpdate()
        if (c.action === 'clearCache') await clearUpdateCache(root, profile, s.prefs.language === 'en', reportUpdate)
        return ''
      case 'updates':
        await runUpdate(main)
        return ''
      case 'picture': {
        if (c.name) {
          const old = s.designs.find((x) => x.name === c.name)
          if (old && (!(await confirmPreset(old.name, true, !!c.value)) || !s.designs.includes(old))) return ''
          s.designs = s.designs.filter((x) => x.name !== c.name)
          if (c.value) s.designs = [{ name: c.name, value: c.value }, ...s.designs].slice(0, 48)
        } else if (c.value) s.scenes[c.key] = c.value
        else delete s.scenes[c.key]
        break
      }
      case 'wallpaper': {
        if (!scenes.includes(c.id as Scene)) break
        const r = await dialog.showOpenDialog(main, {
          properties: ['openFile'],
          filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
        })
        const file = r.filePaths[0]
        if (!file) return ''
        if ((await fs.promises.stat(file)).size > 33554432) throw Error()
        const image = nativeImage.createFromPath(file),
          size = image.getSize()
        if (image.isEmpty() || size.width * size.height > 35000000) throw Error()
        const path = join(profile, 'themes')
        await fs.promises.mkdir(path, { recursive: true })
        const name = crypto.randomUUID() + '.png'
        await fs.promises.writeFile(join(path, name), image.toPNG(), { flag: 'wx' })
        s.wallpaper = name
        const key = c.id as Scene
        s.scenes[key] = { ...(s.scenes[key] || s.scenes.home || picture), source: 'custom', image: name }
        break
      }
      case 'checkFiles': {
        const en = s.prefs.language === 'en'
        const list = c.list==='history'?{ids:[...lib.historyBook.trackIds(true)]}:s.lists.find((l) => l.id === (c.list || 'local'))
        if (!list) return en ? 'Playlist unavailable' : '歌单不可用'
        const items = [...new Set(list.ids)].map((id) => lib.data[id]).filter((t) => t?.path)
        if (!items.length) return en ? 'No local files to check' : '歌单中没有可检查的本地文件'
        const bad = await audit(items)
        for (const t of items) if (lib.data[t.id] === t) publishTrack(s, publicInfo(t))
        refresh()
        if (!bad.length) return en ? 'All files are accessible' : '所有本地文件均可访问'
        const canRelink=items.some(t=>t.missing&&t.fingerprint&&!t.remote)
        const result = await ask({
          kind: 'warning',
          title: en ? bad.length + ' files are unavailable' : bad.length + ' 个文件无法访问',
          description: en ? 'The library entries are kept.' : '曲库中仍保留这些记录。',
          items: bad.map((title) => ({ title })),
          confirm: canRelink ? (en ? 'Find moved files' : '重新关联文件') : undefined
        })
        if (!canRelink || result !== 'confirm') return ''
        const {filePaths}=await dialog.showOpenDialog(main,{properties:['openDirectory']})
        if(!filePaths[0])return ''
        const scanned=await scan(filePaths,{...s.prefs,recursive:true,minimum:0},cache)
        const candidates=relocationCandidates(items,scanned).filter(({to})=>!lib.data[to.id]&&!lib.excludedMusic.has(to.id))
        if(!candidates.length)return en?'No unambiguous matches':'没有唯一匹配的文件'
        let changed=0
        for(let offset=0;offset<candidates.length;offset+=20){
        const pairs=candidates.slice(offset,offset+20)
        const decision = await ask({
          kind: 'link',
          title: (en ? 'Relink matching files?' : '重新关联匹配的文件？')+' '+(offset+1)+'–'+(offset+pairs.length)+' / '+candidates.length,
          description: en ? 'Review each sampled match. Only library paths will change.' : '请核对抽样匹配的原路径和新路径。仅更新曲库记录。',
          items: pairs.map(({ from, to }) => ({ title: from.path!, detail: '→ ' + to.path })),
          confirm: en ? 'Relink' : '确认关联'
        })
        if (decision !== 'confirm') break
        for(const {from,to} of pairs){
          const check=await fingerprint(to.path!).catch(()=>undefined)
          if(!check||check.sample!==from.fingerprint?.sample||fs.existsSync(from.path!)||lib.data[from.id]!==from||lib.data[to.id]||!from.missing)continue
          const replace=(id:string)=>id===from.id?to.id:id
          to.addedAt=from.addedAt
          to.localMatch=from.localMatch
          to.playbackNotes=from.playbackNotes
          to.chapters=from.chapters??to.chapters
          const rules=lib.readings.get(from.id)
          if(rules){lib.readings.set(to.id,rules);lib.readings.delete(from.id)}
          lib.add([to])
          for(const entry of s.lists)entry.ids=entry.ids.map(replace)
          if (s.favoriteMeta?.[trackKey(from.id)]) {
            s.favoriteMeta[trackKey(to.id)] = s.favoriteMeta[trackKey(from.id)]
            delete s.favoriteMeta[trackKey(from.id)]
          }
          s.history=s.history.map(replace)
          lib.listening.relink(from.id, to.id)
          lib.historyBook.relink(from.id, to.id)
          s.queue=s.queue.map(entry=>({...entry,id:replace(entry.id)}))
          queueEdits.replaceId(replace)
          delete lib.data[from.id]
          delete s.tracks[from.id]
          trackChanged(s, from.id)
          if(active(s)?.id===to.id)select(s.current,false,s.time)
          changed++
        }
        refresh()
        }
        return en?'Relinked '+changed+' files':'已重新关联 '+changed+' 个文件'
      }
      case 'restore': {
        const result = await lib.restore()
        if (result === 'restart') {
          exiting = true
          app.relaunch()
          app.exit(0)
        }
        return result
      }
      case 'create': {
        const queueIds = new Map(s.queue.map(e=>[e.key,e.id]))
        if (c.name?.trim())
          s.lists.push({
            id: crypto.randomUUID(),
            title: c.name.trim().slice(0, 100),
            ids: c.fromQueue ? c.pending
              ? (s.queueView?.upcoming ?? []).map(key=>queueIds.get(key)).filter((id):id is string=>!!id)
              : s.queue.map(entry=>entry.id) : [],
            kind: 'local'
          })
        break
      }
      case 'rename': {
        const l = s.lists.find((x) => x.id === c.id)
        if (l && c.name?.trim()) l.title = c.name.trim().slice(0, 100)
        break
      }
      case 'delete':
        if (!['local', 'liked'].includes(c.id)) s.lists = s.lists.filter((l) => l.id !== c.id)
        break
      case 'reveal': {
        const t = lib.data[c.id]
        if (t?.path) shell.showItemInFolder(t.path)
        break
      }
      case 'convert':
        await convert(root, cache, lib.data[c.id])
        if (s.prefs.cachePolicy === 'trim') trimCache(cache, s.prefs.cacheLimit, c.id)
        return ''
      case 'sourcePage': {
        const item = lib.data[c.id]
        const entry = entities.get(c.id)
        const url = item
          ? await sourcePage(item, AbortSignal.timeout(8000)).catch(() => undefined)
          : entry && entityPage(entry)
        if (url) await shell.openExternal(url)
        else return '无可用的来源页面'
        return ''
      }
      case 'downloadLyric':
        await downloads.enqueue({type:'queueDownloads',ids:[c.id],lyrics:true})
        break
      case 'playDownload': {
        const request = downloadRequest,
          session = s.session
        const path = await downloads.completed(c.id)
        const unavailable =
          s.prefs.language === 'en' ? 'Download moved or unavailable' : '下载文件已移走或不可用'
        if (!path || isLyricFormat(extname(path).slice(1).toLowerCase())) return unavailable
        const [local] = await scan([path], { ...s.prefs, recursive: false, minimum: 0 }, cache)
        if (request !== downloadRequest || session !== s.session) return ''
        if (
          !local ||
          lib.published[c.id] !== path ||
          !local.path ||
          local.path.toLowerCase() !== path.toLowerCase()
        )
          return unavailable
        lib.add([local])
        return command({ type: 'play', ids: [local.id], session, doubleClick: true }, true)
      }
      case 'relinkFolder':
        return downloads.relink()
      case 'relinkDownload':
        return downloads.relink(c.id)
      case 'showDownload':
        return downloads.reveal(c.id)
      case 'downloadAlternative':
        downloads.add(c.id, 'music', true)
        break
      case 'download':
        await downloads.enqueue({type:'queueDownloads',ids:[c.id]})
        break
      case 'retry':
        downloads.retry(c.id)
        break
      case 'cancel':
        downloads.hold(s.jobs.filter(j=>j.id===c.id),true)
        break
      case 'favorite': {
        const item = entities.get(c.key) ?? s.favorites.find(e=>entityKey(e)===c.key)
        if (!item) return s.prefs.language==='en'?'Item unavailable':'资源不可用'
        return favorites.setEntity(item,c.value)
      }
      case 'themeFolder': {
        const result = await loadThemeFolders(join(profile, 'themes'))
        if (!result) return ''
        s.themes.push(...result.themes)
        if (result.themes[0]) applyTheme(result.themes[0].id)
        refresh()
        return s.prefs.language === 'en'
          ? 'Imported ' + result.themes.length + ', skipped ' + result.skipped
          : '导入 ' + result.themes.length + ' 个主题，跳过 ' + result.skipped + ' 个'
      }
      case 'importTheme': {
        const theme = await loadTheme(join(profile, 'themes'))
        if (theme) {
          s.themes.push(theme)
          applyTheme(theme.id)
        }
        break
      }
      case 'exportFolder':
      case 'exportTheme': {
        const theme = [...catalog.themes, ...s.themes].find((x) => x.id === s.prefs.theme)
        if (theme) await saveTheme(root, join(profile, 'themes'), theme, c.type === 'exportFolder')
        break
      }
      case 'saveEffect': {
        const name = c.id.trim().slice(0, 40)
        if (!name) break
        const old = s.presets.find((p) => p.name === name)
        if (old && (!(await confirmPreset(name, false, true)) || !s.presets.includes(old))) return ''
        const values = Object.fromEntries(
          Object.keys(sound).map((k) => [k, Reflect.get(s.prefs, k)])
        ) as typeof sound
        s.presets = [{ name, values }, ...s.presets.filter((x) => x.name !== name)].slice(0, 60)
        break
      }
      case 'dropEffect': {
        const old = s.presets.find((p) => p.name === c.id)
        if (old && (await confirmPreset(old.name, false, false))) s.presets = s.presets.filter((p) => p !== old)
        break
      }
      case 'copyTheme': {
        const base = [...catalog.themes, ...s.themes].find((x) => x.id === c.id)
        if (!base) return '主题已失效'
        const id = crypto.randomUUID()
        const { accent, textPrimary, lyricHighlight, spectrum } = c
        s.themes.push({
          id,
          zh: c.name,
          en: c.name,
          colors: { ...base.colors, accent, textPrimary, lyricHighlight, spectrum },
          mode: c.mode,
          background: c.background,
          image: c.image ? base.image : ''
        })
        applyTheme(id)
        break
      }
      case 'foliaAiConfigure': {
        try {
          if (c.enabled && ((c.autoTheme ?? s.prefs.foliaAiAutoTheme) || (c.autoSegmentation ?? s.prefs.foliaAiAutoSegmentation)) &&
              !(c.dailyLimit ?? s.prefs.foliaAiDailyLimit))
            throw new FoliaAiError('quota', '自动任务需要设置每日上限')
          configureFoliaAi({
            endpoint: c.endpoint,
            model: c.model,
            enabled: c.enabled,
            provider: (c.provider ?? s.prefs.foliaAiProvider) as import('../shared/foliaAi').FoliaAiProvider,
            autoSegmentation: c.autoSegmentation ?? s.prefs.foliaAiAutoSegmentation,
            autoTheme: c.autoTheme ?? s.prefs.foliaAiAutoTheme,
            dailyLimit: c.dailyLimit ?? s.prefs.foliaAiDailyLimit
          }, c.apiKey)
          s.prefs.foliaAiEndpoint = c.endpoint
          s.prefs.foliaAiModel = c.model
          s.prefs.foliaAiEnabled = c.enabled
          s.prefs.foliaAiProvider = c.provider ?? s.prefs.foliaAiProvider
          s.prefs.foliaAiAutoSegmentation = c.autoSegmentation ?? s.prefs.foliaAiAutoSegmentation
          s.prefs.foliaAiAutoTheme = c.autoTheme ?? s.prefs.foliaAiAutoTheme
          s.prefs.foliaAiDailyLimit = c.dailyLimit ?? s.prefs.foliaAiDailyLimit
          lib.later()
          refresh()
          return JSON.stringify(readFoliaAiStatus({ endpoint: s.prefs.foliaAiEndpoint, model: s.prefs.foliaAiModel, enabled: s.prefs.foliaAiEnabled }))
        } catch (error) {
          return foliaAiFailure(error)
        }
      }
      case 'foliaAiClearKey':
        clearFoliaAiKey()
        return JSON.stringify({ ok: true })
      case 'foliaAiStatus':
        return JSON.stringify(readFoliaAiStatus({ endpoint: s.prefs.foliaAiEndpoint, model: s.prefs.foliaAiModel, enabled: s.prefs.foliaAiEnabled }))
      case 'foliaAiTest': {
        const started = Date.now()
        try {
          const result = foliaAiJson(await requestFoliaAi('test', {}, fetch, c.jobId, c.probe))
          if (!result || typeof result !== 'object' || (result as { ok?: unknown }).ok !== true)
            throw new FoliaAiError('invalidShape', '连接测试返回格式无效')
          return JSON.stringify({ ok: true, elapsedMs: Date.now() - started })
        } catch (error) {
          return foliaAiFailure(error)
        }
      }
      case 'foliaAiModels': {
        try {
          return JSON.stringify({ ok: true, models: await discoverFoliaAiModels(fetch, c.jobId, c.probe) })
        } catch (error) {
          return foliaAiFailure(error)
        }
      }
      case 'foliaAiCancel':
        return JSON.stringify({ ok: cancelFoliaAi(c.jobId) })
      case 'offlineLyrics':
        return offlineLyrics(main, s, c, lib.data, track =>
          s.prefs.lyricMemory && !privateMode(s) && !s.privateTrack && track.source && !listener(track.source)
            ? memoryRecords.cachedLyrics(track) : undefined)
      case 'foliaEdit':
        return editFoliaProject(main, s, c, useTemporaryLyrics)
      case 'foliaProject':
        try {
          return await transferFoliaProject(main, s, c)
        } catch {
          return foliaAiFailure(new FoliaAiError('invalidShape', '工程与当前歌词不匹配或文件不可用'))
        }
      case 'saveLyricSegments': {
        try {
          saveSegments(s, c.track, c.session, c.rows)
          refresh()
          return JSON.stringify({ ok: true })
        } catch (error) {
          return foliaAiFailure(error)
        }
      }
      case 'foliaAiGenerate': {
        try {
          if(c.auto&&c.task==='theme'&&s.prefs.songThemeMode==='custom')
            throw new FoliaAiError('stale','已固定当前主题')
          const reply = await generateFoliaDraft(s, c)
          if (c.auto && reply.theme) {
            if (s.prefs.songThemes[c.track] || !s.playing || !s.prefs.foliaAiAutoTheme || s.prefs.songThemeMode==='custom')
              throw new FoliaAiError('stale', '自动主题已取消')
            const raw = await command({ type: 'saveSongTheme', track: c.track, session: c.session, pair: reply.pair,
              theme: { name: reply.theme.name, mode: reply.theme.mode, background: reply.theme.background,
                accent: reply.theme.accent, textPrimary: reply.theme.textPrimary,
                lyricHighlight: reply.theme.lyricHighlight, spectrum: reply.theme.spectrum } })
            const saved = JSON.parse(raw)
            if (!saved.ok) recordAutoFailure(c.task, new FoliaAiError(saved.code, ''))
            return raw
          }
          if (c.auto) refresh()
          return JSON.stringify(reply)
        } catch (error) {
          if (c.auto) recordAutoFailure(c.task, error)
          return foliaAiFailure(error)
        }
      }
      case 'saveSongTheme': {
        const track = s.tracks[c.track]
        if (!track || active(s)?.id !== c.track || (c.session !== undefined && s.session !== c.session) ||
            track.video || privateMode(s) || s.privateTrack)
          return foliaAiFailure(new FoliaAiError('unavailable', '当前歌曲不支持单曲主题'))
        const pair = songPair(c.pair, s.lines.map(line => line.text))
        if (c.pair && (!pair || !readablePair(pair))) return foliaAiFailure(new FoliaAiError('contrast', '请检查两种外观的对比度'))
        if (!readableSongTheme(c.theme)) return foliaAiFailure(new FoliaAiError('contrast', '请提高正文和歌词高亮与背景的对比度'))
        const previous = s.prefs.songThemes[c.track]
        const reusable = !!previous && previous !== '-' && !previous.startsWith('#') &&
          previous !== s.prefs.theme && !s.themeArchive.includes(previous) &&
          s.themes.some((theme) => theme.id === previous && theme.category === 'folia-song' && !theme.image) &&
          Object.values(s.prefs.songThemes).filter((value) => value === previous).length === 1
        const id = reusable ? previous : crypto.randomUUID()
        const bindings = bindSongTheme(s.prefs.songThemes, c.track, id)
        if (!bindings) return foliaAiFailure(new FoliaAiError('capacity', '单曲主题数量已达上限'))
        const theme = pair ? (c.theme.mode === 'LIGHT' ? pair.light : pair.dark) : c.theme
        const saved = {
          id,
          folia: pair,
          zh: theme.name,
          en: theme.name,
          mode: theme.mode,
          background: theme.background,
          image: '',
          colors: {
            textPrimary: theme.textPrimary,
            accent: theme.accent,
            lyricHighlight: theme.lyricHighlight,
            spectrum: theme.spectrum
          },
          category: 'folia-song'
        }
        const existing = s.themes.find((item) => item.id === id)
        if (existing) Object.assign(existing, saved)
        else s.themes.push(saved)
        s.prefs.songThemes = bindings
        if (s.prefs.songThemeMode === 'off') s.prefs.songThemeMode = 'manual'
        if (c.apply) {
          s.prefs.theme = id
          applyTheme(id)
        }
        refresh()
        return JSON.stringify({ ok: true })
      }
      case 'starTheme': {
        if ([...catalog.themes, ...s.themes].some((x) => x.id === c.id))
          s.themeStars = s.themeStars.includes(c.id)
            ? s.themeStars.filter((i) => i !== c.id)
            : [c.id, ...s.themeStars]
        break
      }
      case 'deleteTheme':
        return deleteArchivedTheme(s, profile, c.id, lib.save, refresh)
      case 'archiveTheme': {
        if (s.themes.some((x) => x.id === c.id)) {
          s.themeArchive = s.themeArchive.includes(c.id)
            ? s.themeArchive.filter((i) => i !== c.id)
            : [c.id, ...s.themeArchive]
          if (s.prefs.theme === c.id) applyTheme('default')
        }
        break
      }
      case 'captionCorrection':
        return tools.correct(c)
      case 'albumMeasurement':
        return tools.albumMeasurement({...c,ids:c.members})
      case 'styleEstimate':
        if (c.session !== s.session || s.privateTrack || privateMode(s) || !styleDirector.result(s.prefs,c)) return ''
        lib.later()
        refresh()
        return ''
      case 'styleDirector': {
        if (c.session !== s.session) return ''
        const track = lib.data[active(s)?.id ?? '']
        if (c.action === 'activate') {
          styleDirector.activate(s.prefs, track, s.session, privateMode(s) || !!s.privateTrack)
        } else if (c.action === 'draw') {
          styleDirector.cancel()
          styleDirector.draw(s.prefs)
        } else if (track && !track.video && !privateMode(s) && !s.privateTrack) {
          const beats = s.foliaScan?.session === s.session ? s.foliaScan.data?.beatTimes : undefined
          styleDirector.tempo(s.prefs, track, s.session, false, c.action === 'detect',
            s.tools?.notes.measurement?.bpm ?? (beats && estimateTempo(beats)))
        }
        lib.later()
        refresh()
        return ''
      }
      case 'measurement': {
        const result = tools.measurement(c)
        if (s.session === c.session && s.tools?.notes.measurement?.bpm === c.bpm)
          styleDirector.measured(s.prefs, c.session, c.bpm)
        return result
      }
      case 'playbackTools':
        if(c.action==='beginPractice'){
          if(c.session===s.session&&!s.playing&&!s.error&&!s.deferred&&!s.stopping&&c.value!=null&&Math.abs(c.value-s.time)<.2)toggle()
          return ''
        }
        return tools.command(c, main)
      case 'subtitle':
        return tools.load(main, c.id, c.name)
      case 'defaultVideoFolder':
        lib.setDownloadFolders(lib.folder, '')
        break
      case 'chooseVideoFolder':
      case 'chooseFolder': {
        const result = await dialog.showOpenDialog(main, {
          properties: ['openDirectory', 'createDirectory']
        })
        if (!result.canceled && result.filePaths[0]) {
          const path = result.filePaths[0]
          if (c.type === 'chooseFolder') lib.setDownloadFolders(path, lib.videoFolder)
          else lib.setDownloadFolders(lib.folder, path)
        }
        break
      }
      case 'recenter':
        if (s.desktop) desktopDock?.restore(true)
        break
      case 'videoFolder':
      case 'downloadFolder': {
        const folder = (c.type === 'videoFolder' && lib.videoFolder) || lib.folder
        await fs.promises.mkdir(folder, { recursive: true })
        return shell.openPath(folder)
      }
      case 'miniMenu':
        if (s.mini) miniDock?.panel(c.panel, s.queue.length)
        return ''
      case 'trackCredit': {
        if (c.session !== s.session) return '不可用'
        const track = c.entry
          ? s.mini && s.queue.some(row => row.key === c.entry && row.id === c.id) && s.tracks[c.id]
          : active(s)
        if (!track || track.id !== c.id) return '不可用'
        const target = creditAt(track, c.slot)
        if (!target) return '不可用'
        visitCredit(target)
        return ''
      }
      case 'miniAction': {
        if (!s.mini) return '不可用'
        if (c.action === 'quit') return command({ type: 'quit' })
        if (c.action === 'movie') {
          miniDock?.panel(null)
          bring()
          windows.get('main')?.webContents.send('track-tool','settings:lyrics:movie')
          return ''
        }
        const t = active(s)
        if (c.action === 'sleepTimer' ? !s.tools : !miniActions(t)[c.action]) return '不可用'
        if (c.action === 'download')
          return command({ type: 'download', id: t.id })
        bring()
        windows.get('main')?.webContents.send('track-tool', c.action)
        return ''
      }
      case 'islandPosition':
      case 'island':
        if (c.type === 'islandPosition' && (island || c.action !== 'find')) {
          if (island) island.setting(c.action)
          else {
            islandMemory.setting(c.action)
            if (!islandMemory.remember) islandMemory.close()
          }
          return ''
        }
        if (island) {
          island.close()
          return ''
        }
        island = musicIsland({
          visit: visitCredit,
          memory: islandMemory,
          home: () => main.isDestroyed() ? screen.getPrimaryDisplay() :
            screen.getDisplayMatching(main.isMinimized() ? main.getNormalBounds() : main.getBounds()),
          url: base,
          preload: join(dir, '../preload/island.cjs'),
          lookup: (song, online, preferred, signal, onLocalCover) =>
            mediaLyrics(song, lib.data, online, preferred, signal, { search, lyrics }, onLocalCover),
          state: () => s,
          send: command,
          closed: () => {
            island = undefined
            s.island = false
            if (!exiting) refresh()
          }
        })
        if (c.type === 'islandPosition') island.setting('find')
        s.island = true
        break
      case 'mini':
      case 'desktop':
        toggleWindow(c.type)
        return ''
      case 'unlock':
        s.prefs.lock = false
        desktopDock?.sync()
        break
      case 'musicAccounts':
        bring()
        windows.get('main')?.webContents.send('track-tool', 'settings:sources')
        return ''
      case 'main':
        bring()
        return ''
      case 'closeChoice':
        finishClose(c.action, c.remember)
        return ''
      case 'close':
        closeMain()
        return ''
      case 'quit':
        app.quit()
        return ''
      case 'mainClickThrough':
        if (!c.enabled) pointerLock.stop()
        else if (!pointerLock.start(main))
          return s.prefs.language === 'en' ? 'Click-through requires a visible window and a working tray.' : '点击穿透需要主窗口可见且托盘可用。'
        return ''
      case 'fullscreen':
        desktopSettings.fullscreen(main)
        return ''
      case 'wallpaperMode': {
        if (s.windowing?.wallpaper === 'unsupported') return ''
        if (!s.wallpaperEnabled) {
          const en = s.prefs.language === 'en'
          const result = await ask({
            kind: 'settings',
            title: en ? 'Enable live wallpaper?' : '开启动态壁纸？',
            description: en
              ? 'The current track and lyrics will appear behind desktop icons, including after restart. This may use more power. Turn it off from the tray or Desktop settings.'
              : '当前歌曲和歌词会显示在桌面图标下方，重启后自动恢复。动态效果会增加耗电，可随时从托盘或桌面设置关闭。',
            confirm: en ? 'Enable' : '开启壁纸'
          })
          if (result !== 'confirm' || exiting) return ''
          s.wallpaperEnabled = true
        } else s.wallpaperEnabled = false
        desktopSettings.sync()
        trayActions()
        break
      }
      case 'min':
        desktopSettings.minimize(main)
        return ''
      case 'max':
        desktopSettings.toggleMaximize(main)
        return ''
      default:
        return '操作不可用'
    }
  if (s.current && !s.queue.some((e) => e.key === s.current)) select('')
  refresh()
  return ''
}
function recordListening(position: number, running = true) {
  if (!running || !s.playing || s.stopping || s.error || !s.prefs.historyLimit) lib.listening.resetClock()
  else if (lib.historyBook.tick(position)) lib.later()
}
function trusted(event: IpcMainEvent | IpcMainInvokeEvent, main = false) {
  const frame = event.senderFrame
  if (frame !== event.sender.mainFrame || !frame || frame.url.split('#')[0] !== base.split('#')[0])
    return false
  return [...windows].some(([role, w]) => w.webContents === event.sender && (!main || role === 'main'))
}
const shortcutCapture = new WeakSet<IpcMainEvent['sender']>()
const pipewire = createPipewireProbe(process.platform, () => [process.pid, ...app.getAppMetrics().map(m => m.pid)])
const stageProbe = new StageProbe(() => app.getAppMetrics())
const movieExport = new MovieExport()
function connect() {
  app.once('before-quit', () => void movieExport.cancel())
  ipcMain.handle('lyric-movie', (e, request: unknown) => {
    if (!trusted(e, true)) return 'error'
    const session = s.session
    const track = lib.data[active(s)?.id ?? '']
    return movieExport.handle(request, session, async (codec) => {
      const extension = codec === 'vp9' ? 'webm' : 'mov'
      const name = codec === 'vp9' ? 'WebM · VP9 Alpha'
        : codec === 'prores' ? 'ProRes 4444 · RGBA' : 'QuickTime Animation · RGBA'
      const choice = await dialog.showSaveDialog(windows.get('main')!, {
        defaultPath: ((track?.title || 'LightMusic').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100).trim() || 'LightMusic') + '-lyrics.' + extension,
        filters: [{ name, extensions: [extension] }]
      })
      return choice.canceled ? undefined : choice.filePath
    }, {
      root, cache,
      track: movieTrack(track),
      current: () => s.session === session,
      choose: async () => {
        const result = await dialog.showOpenDialog(windows.get('main')!, {
          properties: ['openFile'],
          filters: [{name:s.prefs.language==='en'?'Local audio':'本地音频',extensions:movieAudioFormats}]
        })
        return result.canceled ? undefined : result.filePaths[0]
      }
    })
  })
  let choosingBackdrop = false
  ipcMain.handle('video-backdrop', async (event, remove: unknown) => {
    if (typeof remove !== 'boolean' || !trusted(event, true) || choosingBackdrop) return 'error'
    choosingBackdrop = true
    try {
      let path: string | undefined
      if (!remove) {
        const selected = await dialog.showOpenDialog(windows.get('main')!, {
          properties: ['openFile'], filters: [{ name: s.prefs.language === 'en' ? 'Video' : '视频', extensions: videoFormats }]
        })
        if (selected.canceled || !selected.filePaths[0]) return 'cancel'
        path = selected.filePaths[0]
      }
      s.videoBackdropFile = await backgroundVideo.choose(profile, path)
      s.prefs.videoBackdrop = !remove
      refresh()
      return 'ok'
    } catch {
      return 'error'
    } finally {
      choosingBackdrop = false
    }
  })
  app.once('before-quit', () => stageProbe.stop())
  ipcMain.handle('stage-probe', (event, token: unknown, start: unknown) => {
    if (!trusted(event, true) || typeof token !== 'string' || !/^[a-f0-9-]{36}$/.test(token) || typeof start !== 'boolean') return
    return start ? stageProbe.begin(token, s, mixInstaller.dir) : stageProbe.stop(token)
  })
  const ddc = ddcService(profile, (url, signal) =>
    net.fetch(url, { signal, credentials: 'omit', redirect: 'error' })
  )
  let savingV4a = false
  ipcMain.handle('export-v4a', async (e, options: unknown) => {
    if (!trusted(e, true) || savingV4a || !validV4aExport(options)) throw Error('Invalid export')
    savingV4a = true
    try {
      if (options.format === 'folder') {
        const prefs = structuredClone(s.prefs)
        const choice = await dialog.showOpenDialog(windows.get('main')!, {
          properties: ['openDirectory', 'createDirectory']
        })
        if (choice.canceled || !choice.filePaths[0]) return false
        await saveV4aFolder(choice.filePaths[0], options.name, prefs)
        return true
      }
      const { filename, text } = exportV4a(s.prefs, options)
      const save = await dialog.showSaveDialog(windows.get('main')!, {
        defaultPath: filename,
        filters: [{ name: 'ViPER4Android FX', extensions: [options.format] }]
      })
      if (save.canceled || !save.filePath) return false
      if (!save.filePath.toLowerCase().endsWith('.' + options.format)) throw Error()
      await fs.promises.writeFile(save.filePath, text, { mode: 0o600 })
      return true
    } catch {
      throw Error('ViPER export failed')
    } finally {
      savingV4a = false
    }
  })
  ipcMain.handle('device-effects', (e, request: unknown) => {
    if (!trusted(e, true) || !lib.deviceEffects.handle(s, request)) return false
    refresh()
    return true
  })
  ipcMain.handle('ddc-library', (e, request: unknown) => {
    if (!trusted(e, true)) throw Error('Invalid sender')
    return ddc(request)
  })
  const sourceAccounts = new SourceAccounts({
    entity: cover,
    isFavorite: key => s.favorites.some(item => entityKey(item) === key),
    describe: publicInfo,
    enrich: (source, songs, signal) => sourceAdapter(source)?.enrich?.(songs, signal, true),
    async dispatch(songs, action) {
      putSongs(songs)
      const ids = songs.map(t => t.id)
      if (action === 'download') return command({ type: 'queueDownloads', ids, preview: ids.length > 1 })
      return command({ type: action, ids })
    },
    artwork: song => {
      const src = artwork(song.remote?.albumThumbUrl, song.video)
      return src ? galleryPages([{ src, title: '' }])?.[0]?.src : undefined
    },
    installed: source => !!sourceManifest(source),
    provider: source => sourceAdapter(source)?.account,
    vault: new SourceSessions(profile),
    open: (source, cancel, mode) => platformWindow(source, windows.get('main')!, cancel, mode),
    local: source => (s.lists.find(l => l.id === 'liked')?.ids ?? [])
      .map(id => lib.data[id]).filter(t => t?.source === source),
    async accept(songs, play, index = 0) {
      putSongs(songs)
      const ids = songs.map(t => t.id)
      if (!play) {
        await command({ type: 'like', ids, value: true })
        return
      }
      const before = s.session
      await command({ type: 'play', ids, index })
      if (s.session === before || s.queue[index]?.key !== s.current ||
          s.queue.length !== ids.length || !s.queue.every((e, i) => e.id === ids[i])) return
      // Matched source pages are part of this queue, not manual requests.
      // Every edit or replacement creates a different immutable queue.
      let expected = s.queue
      return (more) => {
        if (s.queue !== expected || exiting) return false
        putSongs(more)
        s.queue = expected = expected.concat(entries(more.map(t => t.id)))
        refresh()
        return true
      }
    }
  })
  app.once('before-quit', () => sourceAccounts.dispose())
  ipcMain.handle('source-account', (event, action: unknown) => {
    if (!trusted(event, true)) throw Error('Invalid sender')
    return sourceAccounts.handle(action)
  })
  ipcMain.on('obs-sample',(event,session:unknown,color:unknown)=>{
    if (trusted(event,true) && s.obsCoverRequested && session===s.session &&
        typeof color==='string' && color.length===7 && /^#[0-9a-f]{6}$/i.test(color))
      connections.accent(s.session,color)
  })
  ipcMain.handle('integration', async (event, action: unknown) => {
    if (!trusted(event, true)) throw Error('Invalid sender')
    const before = s.obsCoverRequested
    const result = await connections.run(action)
    if (s.obsCoverRequested!==before) refresh()
    return result
  })
  ipcMain.on('shortcut-capture',(e,value:unknown)=>{
    if (process.platform !== 'win32' || !trusted(e,true) || typeof value !== 'boolean') return
    if (value) shortcutCapture.add(e.sender)
    else shortcutCapture.delete(e.sender)
  })
  ipcMain.on('decision-ready', (e) => {
    if (!trusted(e, true)) return
    const target = e.sender
    connectDecisions((request) => {
      if (request.decision && !exiting) bring()
      target.send('decision', request)
    })
  })
  ipcMain.on('decision-answer', (e, token, answer) => {
    if (trusted(e, true)) answerDecision(token, answer)
  })
  ipcMain.on('desk-action', (e, event) => {
    if (trusted(e) && windows.get('desktop')?.webContents === e.sender) desktopDock?.handle(event)
  })
  ipcMain.on('probed', (e, id, ok) => {
    if (trusted(e, true) && pendingProbe && id === pendingProbe.id && typeof ok === 'boolean')
      pendingProbe.done(ok)
  })
  ipcMain.handle('find-sources', (e, session, token, currentOnly) => {
    if (
      !trusted(e, true) ||
      !Number.isSafeInteger(session) ||
      typeof token !== 'string' ||
      !token ||
      token.length > 64
    )
      throw Error('Invalid source request')
    return findSources(session, token, currentOnly === true)
  })
  ipcMain.on('audio-warmed', (e, id, ok) => {
    if (trusted(e, true) && warming && warming.id === id) warming.done(ok === true)
  })
  ipcMain.handle('inspect-source', (e, session, token, id) => {
    const menu = sourceMenu
    if (
      !trusted(e, true) ||
      !menu ||
      menu.token !== token ||
      session !== s.session ||
      session !== menu.session
    )
      return
    const track = menuTrack(menu, id)
    if (track) return inspectSource(menu, track)
  })
  ipcMain.on('cancel-sources', (e, token) => {
    if (trusted(e, true) && sourceMenu?.token === token) {
      cancelSourceMenu()
      checkPlaybackQuality()
    }
  })
  // Renderer notifications can only select the saved endpoint or the system
  // default. Discard snapshots for a route that the user already changed.
  ipcMain.on('outputEvent', (e, event, preference) => {
    if (!trusted(e, true) || preference !== outputPreference(s.prefs)) return
    const browser = s.prefs.output === 'browser'
    const key = browser ? 'device' : 'nativeDevice'
    if (event === 'failed' && !browser) return fallbackOutput()
    if (event === 'missing' || event === 'restored') {
      const missing = event === 'missing'
      if (!s.prefs[key] || !!s.deviceMissing === missing) return
      s.deviceMissing = missing
      if (missing) pauseLostOutput()
      if (missing && !s.prefs.restoreOutput) {
        s.prefs[key] = ''
        s.deviceMissing = false
      }
    } else if (event === 'default') {
      if (browser || (s.prefs[key] && !s.deviceMissing)) return
    } else if (event !== 'retry' || !s.outputFallback || browser) return
    if (!browser) {
      sink.stop(event)
      s.outputInfo = ''
      s.outputFallback = false
    }
    refresh()
  })
  let choosingInk = false
  ipcMain.handle('stroke-models', async (e) => {
    const main = windows.get('main')
    if (!main || !trusted(e, true) || choosingInk) return
    choosingInk = true
    try {
      const choice = await dialog.showOpenDialog(main, {
        title: s.prefs.language === 'en' ? 'Choose both full6 and own2' : '同时选择 full6 和 own2 原版权重',
        properties: ['openFile', 'multiSelections'], filters: [{ name: 'bihua', extensions: ['bin'] }]
      })
      if (choice.canceled || !trusted(e, true)) return
      return (await readStrokes(choice.filePaths)) ?? []
    } catch { return [] } finally { choosingInk = false }
  })
  ipcMain.handle('stem-window', async (e, session, index, native = false, shift = 0) => {
    if (!trusted(e, true) || typeof native !== 'boolean' || !Number.isSafeInteger(session) || session !== s.session ||
        !Number.isSafeInteger(index) || index < -2 || index > 160 || !Number.isSafeInteger(shift)) return
    const local = replacement ?? lib.data[active(s)?.id ?? '']
    const result = stemSource.window(s, local, session, index, native, shift)
    if (index === -1 && stemSource.active(s, local) && s.foliaScan?.status === 'analyzing') {
      foliaScan.stop()
      delete s.foliaScan
      broadcast('state', s)
    }
    if (index === -2) syncAutoMix()
    return result
  })
  ipcMain.handle('folia-window', (e, job, index, summary) =>
    trusted(e, true) && typeof job === 'string' && job.length === 36 && Number.isSafeInteger(index) && index >= 0 &&
      index <= 162 && s.prefs.foliaAnalysis === true && !s.prefs.mixSuspend && s.prefs.transition !== 'automix' &&
      s.foliaScan?.session === s.session && !privateMode(s) && !s.privateTrack
      ? foliaScan.window(job, index, summary) : undefined
  )
  ipcMain.handle('mix-window', (e, session, key, stamp) =>
    trusted(e, true) ? autoMix.neuralWindow(s, session, key, stamp) : undefined
  )
  ipcMain.handle('endpoints', (e) => (trusted(e, true) ? endpoints() : []))
  ipcMain.handle('captions', (e, revision) =>
    trusted(e, true) && Number.isSafeInteger(revision) ? tools.get(revision) : []
  )
  let snapshotPending = debugSnapshot
  ipcMain.on('queue-resync', (e) => {
    if (!trusted(e)) return
    const w = BrowserWindow.fromWebContents(e.sender)
    if (!w) return
    queueSenders.delete(w)
    e.sender.send('state', stateFor(w))
    // App is dynamically imported after the document has loaded. Wait for
    // its first state request before letting VS Code attach to the page.
    if (snapshotPending && w === windows.get('main')) {
      snapshotPending = false
      try {
        fs.writeFileSync(join(app.getAppPath(), '.lightmusic-renderer-ready'), '')
      } catch (error) {
        console.warn('无法通知调试器连接主窗口', error)
      }
    }
  })
  ipcMain.handle('initial', (e) => (trusted(e) ? s : undefined))
  // The dialog belongs to the main frame. Closing it must never close its host.
  let biliFrame: IpcMainInvokeEvent['senderFrame'] = null
  ipcMain.handle('bili-window', (e, term: unknown, title: unknown = '') => {
    if (!trusted(e, true) || !installedSources.includes('BI') || !isBiliDetailTerm(term) ||
        typeof title !== 'string' || title.length > 240) return false
    const main = windows.get('main')
    if (!main || main.isDestroyed()) return false
    biliFrame = e.senderFrame
    e.sender.send('bili-details', { term, title })
    present(main, 'focus')
    return true
  })
  ipcMain.handle('bili-window-close', (e) => {
    if (!trusted(e, true) || biliFrame !== e.senderFrame) return false
    biliFrame = null
    e.sender.send('bili-details', null)
    return true
  })
  ipcMain.on('diagnostic-heap', (e, id, bytes) => {
    if (trusted(e, true)) recorder.heap(id, bytes)
  })
  ipcMain.handle('developer-recording', async (e, kind, action, after) => {
    if (!trusted(e, true) || (kind !== 'memory' && kind !== 'runtime') ||
        !Number.isSafeInteger(after) || after < 0) throw Error('Invalid recording request')
    if (action === 'clear') recorder.clear(kind)
    else if (action === 'folder') {
      const folder = await recorder.folder(kind)
      if (await shell.openPath(folder)) throw Error('Cannot open log folder')
    } else if (action !== 'read') throw Error('Invalid recording action')
    return recorder.read(kind, after)
  })
  ipcMain.handle('developer-info', (e): DeveloperInfo => {
    if (!trusted(e, true)) throw Error('窗口不可用')
    const has = (file: string) => fs.existsSync(join(root, file))
    const win = process.platform === 'win32'
    return {
      version: app.getVersion(),
      packaged: app.isPackaged,
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      resources: {
        icons: has('logo.png') && (!win || has('logo.ico')),
        themes: catalog.themes.every((theme) => !theme.image || has('theme/images/' + theme.image)),
        updater: has('update.json') && has('update.cjs'),
        captions: captionsAvailable(),
        dictionary: fs.existsSync(join(app.getAppPath(), 'node_modules/kuromoji/dict/base.dat.gz')),
        ...(win ? { gstreamer: has('gstreamer/bin/gst-launch-1.0.exe') } : {})
      }
    }
  })
  ipcMain.handle('open-developer-tools', (e) => {
    if (!trusted(e, true)) throw Error('窗口不可用')
    if (e.sender.isDevToolsOpened()) e.sender.devToolsWebContents?.focus()
    else e.sender.openDevTools({ mode: 'detach' })
  })
  ipcMain.handle('history-page', (e, offset) => {
    if (!trusted(e, true) || !Number.isSafeInteger(offset) || offset < 0)
      throw Error('Invalid history request')
    // One page per message. Moving a string avoids cloning every nested slot object
    // through both IPC and contextBridge when advancing a long timeline.
    return JSON.stringify(lib.historyBook.page(offset, lib.data))
  })
  ipcMain.handle('listening-report', (e, query, scope, details, library) => {
    if (!trusted(e, true) || !validQuery(query)) throw Error('Invalid report request')
    if (scope !== undefined && !validHistoryScope(scope)) throw Error('Invalid history selection')
    if (details !== undefined && typeof details !== 'boolean') throw Error('Invalid report details')
    if (library !== undefined && typeof library !== 'boolean') throw Error('Invalid report library')
    return lib.historyBook.report(query, scope, details, new Date(), library)
  })
  ipcMain.handle('listening-poster', async (e, range, data) => {
    if (!trusted(e, true) || !validQuery(range) || typeof range==='number' || range.kind!=='custom' || !(data instanceof Uint8Array) ||
        data.length > 8 * 1024 * 1024 || data.length < 24) throw Error('Invalid poster request')
    const bytes = Buffer.from(data)
    if (bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
        bytes.readUInt32BE(16) !== 1200 || bytes.readUInt32BE(20) !== 1600) throw Error('Invalid poster')
    const { canceled, filePath } = await dialog.showSaveDialog(windows.get('main')!, {
      defaultPath: 'LightMusic-' + isoDay(range.day) + (range.end===range.day?'':'_'+isoDay(range.end)) + '.png',
      filters: [{ name: 'PNG', extensions: ['png'] }]
    })
    if (canceled || !filePath) return false
    if (!/\.png$/i.test(filePath)) throw Error('Invalid file type')
    await fs.promises.writeFile(filePath, bytes)
    return true
  })
  ipcMain.handle('command', async (e, c) => {
    if (!trusted(e) || !c || typeof c.type !== 'string') return '无效操作'
    if (
      !trusted(e, true) &&
      ![
        'toggle',
        'previous',
        'next',
        'desktop',
        'mini',
        'main',
        'like',
        'seek',
        'settings',
        'unlock',
        ...(windows.get('mini')?.webContents === e.sender && s.mini ? ['trackCredit'] : []),
        ...(windows.get('mini')?.webContents === e.sender ? ['select', 'miniMenu', 'miniAction', 'volumeStep'] : []),
        ...(windows.get('mini')?.webContents === e.sender &&
          (c.action==='next'||c.action==='release') && Array.isArray(c.keys) &&
          c.keys.length===1 && Number.isInteger(c.version) ? ['queueEdit'] : [])
      ].includes(c.type)
    )
      return '不可用'
    const parsed = (c.type === 'queueEdit' ? queueEditSchema : commandSchema).safeParse(c)
    if (!parsed.success) return '参数不正确'
    try {
      return await command(parsed.data as Command)
    } catch {
      return '操作失败，请检查文件格式与权限'
    }
  })
  ipcMain.handle('sheets', (e, id, preview) => {
    if (!trusted(e, true) || typeof id !== 'string' || !Object.hasOwn(lib.data, id)) throw Error()
    return sheets(
      lib.data[id],
      z
        .string()
        .regex(/^\d{1,24}$/)
        .optional()
        .parse(preview)
    )
  })
  ipcMain.handle('readTags', (e, ids) => {
    if (!trusted(e, true)) throw Error()
    return readTags(lib, z.array(z.string().max(512)).min(1).max(5000).parse(ids))
  })
  ipcMain.handle('guide-import', async (event, source: unknown): Promise<ImportOutcome> => {
    if (!trusted(event, true)) throw Error('Invalid sender')
    const input = guideImportSchema.parse(source)
    try {
      return await addFiles(Array.isArray(input) ? input : await pickMusic(input))
    } catch {
      return { kind: 'failed' }
    }
  })
  ipcMain.handle('drop', (e, files, list) =>
    trusted(e, true)
      ? importFiles(
          z.array(z.string().max(32768)).max(20000).parse(files),
          z.string().max(512).optional().parse(list)
        )
      : ''
  )
  ipcMain.handle('recommendation-tags', (e, kind, source, force) => {
    if (!trusted(e, true)) throw Error('窗口不可用')
    return tagOptions(
      z.enum(kinds).parse(kind),
      z.enum(['ALL', ...installedSources]).parse(source),
      force === true
    )
  })
  // Collection information and its track list have independent requests, retries and lifetimes.
  for (const detailKind of ['playlist', 'artist', 'radio', 'user', 'rank'] as const) {
    ipcMain.on('cancel-' + detailKind + '-info', (e, source, id) => {
      if (!trusted(e, true) || typeof source !== 'string' || typeof id !== 'string') return
      if (summaryTask?.key === entityKey({ kind: detailKind, source, id })) summaryTask.control.abort()
    })
    ipcMain.handle(detailKind + '-info', async (e, source, id, force = false) => {
      if (
        !trusted(e, true) ||
        typeof source !== 'string' ||
        typeof id !== 'string' ||
        typeof force !== 'boolean' ||
        !(detailKind === 'rank'
          ? /^[\w-]{1,120}$/.test(id) && sourceManifest(source)?.browse.includes('rank')
          : detailKind === 'user'
            ? validUserId(source, id)
            : detailKind === 'artist'
              ? validArtistId(source, id) && source !== 'DB'
              : detailKind === 'radio'
                ? source !== 'DB' && validRadioId(source, id)
                : validPlaylistId(source, id))
      )
        throw Error('invalid ' + detailKind)
      const key = entityKey({ kind: detailKind, source, id })
      summaryTask?.control.abort()
      const previous =
        entities.get(key) || s.favorites.find((item) => entityKey(item) === key) || commentAuthors.get(key)
      const hit = !force && recentSummary(key)
      if (hit) return catalogueSummary(hit, previous)
      const control = new AbortController()
      summaryTask = { control, key }
      const signal = AbortSignal.any([control.signal, AbortSignal.timeout(9000)])
      try {
        if (detailKind === 'rank') {
          // Most providers only publish chart metadata in their directory.
          const item =
            (!force && previous) ||
            (await browse('rank', '', 1, signal, source, force)).items.find(
              (entry) => entry.kind === 'rank' && entityKey(entry) === key
            )
          signal.throwIfAborted()
          if (!item) return previous ? { item: previous, tags: [], partial: true } : undefined
          return catalogueSummary({ item, tags: [], tracks: item.trackCount }, previous)
        }
        const value =
          detailKind === 'user'
            ? await userInfo(source, id, signal, previous)
            : detailKind === 'artist'
              ? await artistInfo(source, id, signal)
              : detailKind === 'radio'
                ? await radioInfo(source, id, signal)
                : await playlistInfo(source, id, signal, true)
        signal.throwIfAborted()
        cacheSummary(value)
        return catalogueSummary(value, previous)
      } catch {
        if (control.signal.aborted || !previous) return
        cover(previous)
        return { item: previous, tags: [], partial: true }
      } finally {
        if (summaryTask?.control === control) summaryTask = undefined
      }
    })
  }
  let detailsTask: {id: string; control: AbortController} | undefined
  ipcMain.on('cancel-netease', (e, id) => {
    if (trusted(e, true) && typeof id === 'string' && id.length <= 512 && detailsTask?.id === id)
      detailsTask.control.abort()
  })
  for (const channel of ['netease-info', 'netease-match']) {
    ipcMain.handle(channel, async (e, raw, selection: unknown) => {
      if (!trusted(e, true)) throw Error('source')
      const choices = channel === 'netease-match' ? matchSelection.optional().parse(selection) : undefined
      if (!sourceManifest('NC') && (!choices || Object.values(choices).includes('online'))) throw Error('source')
      const id = z.string().min(1).max(512).parse(raw)
      if (active(s)?.id !== id || !Object.hasOwn(lib.data, id)) throw Error('track')
      const track = lib.data[id]
      const match = channel === 'netease-match'
      if (match ? !!track.source : track.source !== 'NC') throw Error('source')
      detailsTask?.control.abort()
      const control = new AbortController()
      detailsTask = {id, control}
      const signal = AbortSignal.any([control.signal, AbortSignal.timeout(match ? 90000 : 8000)])
      const session = s.session
      const current = () => !signal.aborted && s.session === session && active(s)?.id === id && lib.data[id] === track
      try {
        if (match) return await localLibrary.fill.matchOne(track, signal, current, choices, lyrics, data => {
          // A file opened by hand is pinned for this session. Save the preference for the next play.
          if (!current() || manualLyricSession === session) return
          if (!data) return loadSongLyrics(track, true)
          lyricRequest?.abort()
          s.lyricLookup = undefined
          s.lyricProvider = data.matchedSource
          displayLyrics(s, refresh, data)
        })
        const { info, other } = await neteaseDetails(track, signal)
        if (!current()) throw Error('cancelled')
        if (other) putSongs([other])
        return info
      } catch {
        // Never propagate file names, digest queries or upstream responses to the renderer.
        throw Error('NetEase details unavailable')
      } finally {
        if (detailsTask?.control === control) detailsTask = undefined
      }
    })
  }
  // Keep preview cancellation independent from the catalogue scrolling behind it.
  ipcMain.on('cancel-chart-leaders', (e, key) => {
    if (trusted(e, true) && chartPreview && chartPreview.key === key) chartPreview.task.abort()
  })
  ipcMain.handle('chart-leaders', async (e, rawKey, retry): Promise<ChartPreview> => {
    if (!trusted(e, true) || typeof retry !== 'boolean') throw Error('window')
    const key = z.string().min(1).max(240).parse(rawKey)
    const item = entities.get(key) ?? s.favorites.find((t) => entityKey(t) === key)
    if (!item || item.kind !== 'rank' || item.id.length > 200) throw Error('chart')
    const source = z.enum(installedSources).parse(item.source || 'NC')
    if (!sourceManifest(source)?.browse.includes('rankId')) throw Error('source')
    chartPreview?.task.abort()
    const task = new AbortController()
    chartPreview = { key, task }
    const signal = AbortSignal.any([task.signal, AbortSignal.timeout(15000)])
    try {
      const data = await browse('rankId', item.id, 1, signal, source, retry)
      signal.throwIfAborted()
      if (!trusted(e, true)) throw Error('window')
      if (data.bili?.chart?.length)
        return chartPreviewRows(data.bili.chart.filter((t) => leaderRank(t.rank)).slice(0, 3)
          .map((video) => ({ rank: video.rank, title: video.title, by: video.singer, video })), data.bili.chart.length)
      if (data.kg?.excerpt?.length)
        return chartPreviewRows(data.kg.excerpt.filter((t) => leaderRank(t.rank)).slice(0, 3)
          .map((t) => ({ rank: t.rank, title: t.name, by: t.by })), data.kg.excerpt.length)
      if (data.failed?.length && !data.songs.length && !data.items.length) throw Error('unavailable')
      if (!data.songs.length && data.items.some((t) => t.kind === 'album')) {
        const albums = data.items.filter((t) => t.kind === 'album').slice(0, 3)
        return chartPreviewRows(albums.map((t, i) => ({ rank: i + 1, title: t.name, by: t.by })), albums.length)
      }
      const gaps = data.ncGap?.positions ?? data.kg?.unavailablePositions
      const ranks = data.chartOrder ?? chartRanks(data.songs.map((t) => data.chart?.[t.id]?.rank), gaps)
      const top = data.songs.map((song, i) => ({ song, rank: ranks[i] }))
        .filter(({ rank, song }) => leaderRank(rank) && !song.video && song.source === source)
        .sort((a, b) => a.rank - b.rank).slice(0, 3)
      if (top.length) {
        putSongs(top.map(({ song }) => song))
        refresh()
      }
      const rows = top.map(({ rank, song }) => ({ rank, title: song.title, by: song.artist, track: publicInfo(song) }))
      return chartPreviewRows(rows, data.chartSlots ?? ranks.length, gaps)
    } finally {
      if (chartPreview?.task === task) chartPreview = undefined
    }
  })
  ipcMain.handle('discover', async (e, kind, term, page, rawSource = 'NC', retry = false, options = {}) => {
    const source = z.enum(['ALL', ...installedSources]).parse(rawSource)
    const countOnly = kind === 'comments' && page === 1 && options?.commentCountOnly === true
    if (!trusted(e, true)) {
      // The mini player can only read the total for the currently playing resource.
      const track = active(s)
      if (
        !countOnly ||
        !trusted(e) ||
        !s.mini ||
        windows.get('mini')?.webContents !== e.sender ||
        !track ||
        !canComment(track) ||
        source !== commentSource(track) ||
        term !== commentTerm(track, false)
      )
        throw Error('窗口不可用')
    }
    if (['suggest', 'trends', 'comments'].includes(kind)) {
      const query = z.string().max(200).parse(term)
      const index = z.number().int().min(1).max(500).parse(page)
      // Account-specific votes must never enter the public page cache or a guest request in flight.
      const personalized =
        kind === 'comments' &&
        (source === 'NC' ||
          (source === 'KG' && !!kgCommentTarget(query)) ||
          (source === 'QQ' && /^(?:new|hot)\.song\./.test(query)) ||
          source === 'BI')
      const account = personalized ? listener(source) : undefined
      const data = account
          ? await accountComments(source, query, index, account.client, retry === true)
          : kind === 'comments'
            ? retry === true
              ? await browse('comments', query, index, AbortSignal.timeout(6500), source, true)
              : await commentPage(source, query, index)
            : await browse(z.enum(kinds).parse(kind), query, index, AbortSignal.timeout(6500), source)
      if (personalized && account !== listener(source)) throw Error('changed')
      if (countOnly) return { items: [], songs: [], total: data.total }
      return data.threads ? { ...data, threads: prepareAvatars(data.threads, data.commentSource || source) } : data
    }
    if (kind === 'programSearch' && typeof term === 'string') {
      const direct = programInput(term, source)
      if (direct) term = programLink(direct)
    }
    const tool = kind === 'mv' && options?.tool === true
    const fromPlayer = options?.fromPlayer === true
    const category =
      kind === 'programSearch' && (source === 'ME' || source === 'ALL')
        ? z
            .string()
            .max(100)
            .parse(options?.category ?? '')
        : ''
    const task = new AbortController()
    if (source === 'XM' && kind === 'radioId' && typeof term === 'string' && term.startsWith('fm_') && retry === true) {
      // Programme refresh must never cancel a foreground catalogue request.
      const r = await browse('radioId', z.string().max(50).parse(term), 1, AbortSignal.timeout(8000), 'XM', true)
      // An initial request may have failed before this station was registered.
      const missing = r.songs.filter(song => !lib.data[song.id])
      if (missing.length) putSongs(missing)
      return { items: [], songs: r.songs.map(song => publicInfo(lib.data[song.id] || song)), xm: r.xm, more: false }
    }
    if (tool) {
      videoQuery?.abort()
      videoQuery = task
    } else if (fromPlayer) {
      creditQuery?.abort()
      creditQuery = task
    } else {
      catalogueQuery?.abort()
      catalogueQuery = task
    }
    const previewId = source === 'KW' && page === 1 && ['rankId', 'hotSongs', 'new', 'rising'].includes(kind)
      ? z.number().int().positive().safe().optional().parse(options?.previewId)
      : undefined
    const data = await browse(
      z.enum(kinds).parse(kind),
      z.string().max(200).parse(term),
      z.number().int().min(1).max(500).parse(page),
      source === 'ALL' && isMusicHall(kind)
        ? task.signal
        : AbortSignal.any([
            task.signal,
            AbortSignal.timeout(sections.includes(kind) && source !== 'ALL' ? 12000 : 15000)
          ]),
      source,
      retry === true,
      category,
      previewId ? (songs, page) => {
        if (task.signal.aborted || e.sender.isDestroyed() || !trusted(e, true)) return
        putSongs(songs)
        e.sender.send('chart-ready', { id: previewId, songs: songs.map((song, i) => {
          const rank = page.chartOrder?.[i]
          return rank ? { ...publicInfo(song), chart: { rank, period: '' } } : publicInfo(song)
        }) })
      } : undefined
    )
    if (task.signal.aborted) throw Error('查询已取消')
    if (!tool && !fromPlayer && retry !== true && sections.includes(kind) && term.trim() && page === 1) {
      s.catalogSearches[kind] = [term, ...(s.catalogSearches[kind] || []).filter((v) => v !== term)].slice(
        0,
        s.prefs.searchLimit
      )
      if (s.prefs.rememberSources && !browsePaused(s)) s.sourceMemory[kind] = source
    }
    // A pasted ID or song credit can open a directory without a preceding tile.
    const direct = /^(album|playlist|rank|artist|radio|user)Id$/.exec(kind)
    if (direct && page === 1 && data.songs.length) {
      const item: Entity = { source, kind: direct[1] as Entity['kind'], id: term, name: data.album?.item.name || term, by: '' }
      if (!entities.has(entityKey(item))) cover(item)
    }
    const items = data.items.map(catalogueCard)
    let album: PlaylistInfo | undefined
    if (data.album) {
      cacheSummary(data.album)
      album = catalogueSummary(data.album, entities.get(entityKey(data.album.item)))
    }
    putSongs(data.songs)
    const preview = data.bili?.preview
    const bili = data.bili
      ? {
          ...data.bili,
          ...(preview && {
            preview: {
              ...preview,
              images: galleryPages(preview.images.map((src) => ({ src, title: '' })))!.map((t) => t.src)
            }
          }),
          ...(data.bili.episodes && {
            episodes: data.bili.episodes.map((episode) => ({
              ...episode,
              ...(episode.cover && {
                cover: galleryPages([{ title: episode.title, src: episode.cover }])?.[0]?.src
              })
            }))
          })
        }
      : undefined
    refresh()
    return {
      items,
      album,
      songs: data.songs.map((song, i) => {
        const position = data.chart?.[song.id]
        const rank = data.chartOrder?.[i]
        if (rank) return { ...publicInfo(song), chart: { period: '', ...position, rank } }
        if (position) return { ...publicInfo(song), chart: position }
        const hit = data.lyricHits?.[song.id]
        return hit ? { ...publicInfo(song), lyricHit: hit } : publicInfo(song)
      }),
      bili,
      kg: data.kg,
      xm: data.xm?.subjects ? {
        ...data.xm,
        subjects: data.xm.subjects.map(t => ({ ...t, cover: t.cover ? galleryPages([{ title: t.title, src: t.cover }])?.[0]?.src : undefined }))
      } : data.xm,
      ncGap: data.ncGap,
      photos: galleryPages(data.photos),
      categories: data.categories,
      notes: data.notes,
      failed: data.failed,
      more: data.more,
      total: data.total
    }
  })
  ipcMain.on('cancel-lookup',(e,id)=>{
    if(trusted(e,true)&&activeLookup && id===activeLookup.id)activeLookup.task.abort()
  })
  ipcMain.handle('lookup',async(e,rawId,input,rawPreview)=>{
    if(!trusted(e,true))throw Error('window')
    const id=z.number().int().positive().safe().parse(rawId)
    const request=lookupSchema.parse(input)
    const wantsPreview=z.boolean().optional().parse(rawPreview)
    const {kind,source,page}=request
    const episode=kind==='programSearch'?programInput(request.term,source):undefined
    if(episode){request.term=programLink(episode);request.source=z.enum(installedSources).parse(episode.source)}
    const {term}=request
    activeLookup?.task.abort()
    const task=new AbortController()
    activeLookup={id,task}
    try{
      const data=await searchLookup(request,task.signal,{
        item:catalogueCard,
        songs:tracks=>{putSongs(tracks);return tracks.map(publicInfo)}
      },wantsPreview ? partial=>{
        if(!task.signal.aborted && !e.sender.isDestroyed()){
          e.sender.send('lookup-ready',{id,page:partial})
          refresh()
        }
      } : undefined, undefined, {
        legacy:process.env.LIGHTMUSIC_SEARCH_RANKING==='legacy',
        legacyPreview:process.env.LIGHTMUSIC_SEARCH_PREVIEW==='legacy',
        diversity:process.env.LIGHTMUSIC_SEARCH_DIVERSITY!=='0',
        fuzzy:process.env.LIGHTMUSIC_SEARCH_SPELLING!=='0',
        pinyin:process.env.LIGHTMUSIC_SEARCH_PINYIN!=='0'
      })
      task.signal.throwIfAborted()
      if(page===1&&!request.retry&&data.responded&&(episode||!/^https?:/i.test(term))){
        if(s.prefs.rememberSources && !browsePaused(s))s.sourceMemory[kind]=source
        const music=kind==='music'
        const history=music?s.searches:s.catalogSearches[kind]||[]
        const next=[term,...history.filter(x=>x!==term)].slice(0,s.prefs.searchLimit)
        if(music)s.searches=next
        else s.catalogSearches[kind]=next
      }
      if(kind==='music'){
        s.partialPages=request.retry?(data.failed.length?s.partialPages??{}:restoredPage(s.partialPages,source,page)):missedPages(page===1?undefined:s.partialPages,page,data.failed)
        s.partial=Object.keys(s.partialPages)
      }
      refresh()
      return data
    }finally{if(activeLookup?.task===task)activeLookup=undefined}
  })
  ipcMain.handle('search', async (e, q, source, page, retry = false) => {
    if (!trusted(e, true)) return []
    const term = z.string().trim().min(1).max(200).parse(q)
    query?.abort()
    const task = (query = new AbortController())
    const partial: string[] = []
    let cause = ''
    const rows = await search(
      term,
      z.enum(['ALL', ...installedSources]).parse(source),
      z.number().int().min(1).max(500).parse(page),
      task.signal,
      (key, reason) => {
        cause = reason
        partial.push(key)
      }
    ).catch((e) => {
      if (!task.signal.aborted && cause && source !== 'ALL') throw Error('search-' + cause)
      throw e
    })
    if (task.signal.aborted) return []
    if (retry === true) {
      s.partialPages = restoredPage(s.partialPages, source, page)
    } else {
      s.partialPages = missedPages(page === 1 ? undefined : s.partialPages, page, partial)
      if (page === 1) {
        if (s.prefs.rememberSources && !browsePaused(s)) s.sourceMemory.music = source
        s.searches = [term, ...s.searches.filter((x) => x !== term)].slice(0, s.prefs.searchLimit)
      }
    }
    s.partial = Object.keys(s.partialPages)
    putSongs(rows)
    refresh()
    return rows.map(publicInfo)
  })
  ipcMain.on('pcm', (event, token, rate, bytes) => {
    if (
      !trusted(event, true) ||
      token !== (s.pcmSession ?? s.session) ||
      !s.playing ||
      sharedOutput() ||
      !(bytes instanceof Uint8Array) ||
      bytes.length !== 4096
    )
      return
    sink.push(
      token,
      rate,
      s.prefs.autoRate ? 0 : s.prefs.rate,
      s.prefs.depth,
      s.prefs.output === 'exclusive',
      bytes,
      s.deviceMissing ? '' : s.prefs.nativeDevice,
      s.prefs.resampleQuality,
      s.prefs.lowLatency
    )
  })
  ipcMain.on('clock', (e, c: Clock) => {
    if (
      !trusted(e, true) ||
      c.session !== s.session ||
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.duration) ||
      !Array.isArray(c.bins) ||
      c.bins.length > 512
    )
      return
    if (s.deferred || mePlayer) return
    recordListening(c.time)
    s.time = c.time
    connections.sample(c.bins)
    const durationKnown = !s.duration && c.duration > 0
    s.duration = c.duration || s.duration
    const repeatFadeReady = durationKnown && s.prefs.transition === 'crossfade' && isSingleRepeat(s)
    if (sectionTimeline.sample(s, c.time, c.bins) || repeatFadeReady || (durationKnown && s.prefs.transition === 'automix')) {
      syncAutoMix()
      broadcast('state', s)
    }
    if (tools.tick()) return
    if (tools.sleep.sample(c.live === true, c.buffering === true)) return
    if (tools.sleep.plan.timer && timerBlocksNext !== tools.sleep.blocked) refresh()
    broadcast('clock', c, true)
  })
  ipcMain.on('report', (e, key, event, msg, position) => {
    if (!trusted(e, true) || key !== s.session || s.stopping || mePlayer) return
    if (event === 'advance') {
      if (tools.sleep.blocked) return
      // Never advance a stale shuffle entry after a seek, manual choice or reorder.
      const current = active(s)
      const smart =
        s.prefs.transition === 'automix' && s.autoMix?.key === msg && s.autoMix?.session === key
          ? s.autoMix?.plan
          : undefined
      const overlap = ['automix', 'crossfade'].includes(s.prefs.transition)
        ? s.prefs.crossfadeSeconds * s.prefs.speed
        : 0
      if (
        s.playing &&
        !s.deferred &&
        current &&
        !current.video &&
        (sharedOutput() || !!s.outputInfo) &&
        s.prefs.transition !== 'normal' &&
        typeof msg === 'string' &&
        s.nextKey === msg &&
        order.peek(s.queue, s.current, s.prefs.mode, 1, true) === msg &&
        s.duration > 0 &&
        s.duration - s.time <=
          Math.max(overlap + repeatFadeOffset(s), smart ? s.duration - smart.exit - smart.seconds * 0.5 : 0) + 0.6
      ) {
        const incoming =
          smart &&
          typeof position === 'number' &&
          Number.isFinite(position) &&
          position >= smart.entry &&
          position <= smart.entry + smart.seconds * smart.rate + 0.4
            ? position
            : 0
        completedEpisode()
        move(1, true, true, incoming)
      }
    } else if (event === 'ended') {
      if (!s.playing || s.deferred) return
      completedEpisode()
      const prepared =
        typeof msg === 'string' &&
        s.playing &&
        !active(s)?.video &&
        (s.prefs.transition !== 'normal' || (s.prefs.preload && !!s.next)) &&
        s.nextKey === msg &&
        order.peek(s.queue, s.current, s.prefs.mode, 1, true) === msg
      move(1, true, prepared)
    } else if (event === 'failed') {
      if (tools.sleep.plan.waitingKey && active(s)?.video) {
        tools.sleep.end('failed')
        fail(s.prefs.language === 'en' ? 'Track unavailable' : '当前曲目播放失败')
        return
      }
      if (active(s)?.video) {
        if (s.playing && s.prefs.skipFailed && s.prefs.videoMode === 'next') {
          const next = failures.next(
            s.queue.filter((e) => s.tracks[e.id]?.video),
            s.current,
            102,
            order,
            s.prefs.skipLimit
          )
          if (next) {
            void advanceVideo(next, true)
            return
          }
        }
        tools.sleep.end('failed')
        s.playing = false
        fail('视频当前无法播放，请检查格式或可用画质')
        return
      }
      recoverAudio(String(msg).slice(0, 140))
    } else if (event === 'started') {
      playbackStarted()
    }
  })
  return sourceAccounts
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  // The debug inspector can stay attached after the final quit event.
  // By this point all windows have closed and the library flush has ended.
  app.once('quit', () => app.releaseSingleInstanceLock())
  app.on('second-instance', () => {
    if (windows.size) bring()
  })
  app.on('browser-window-focus', syncBackgroundKeys)
  app.on('browser-window-blur', () => setImmediate(syncBackgroundKeys))
  let savingOnExit = false
  app.on('before-quit', (event) => {
    if (savingOnExit) return event.preventDefault()
    if (exiting) return
    nativeMedia?.close()
    directoryLoad?.abort()
    floatingVideo?.flush()
    lib?.historyBook.finish('interrupted')
    backgroundKeys.release()
    fmRecorder.stop()
    recorder.close()
    musicCare.close()
    musicImport.stop()
    localLibrary?.close()
    environment.close()
    closeMePlayer()
    disconnectDecisions()
    desktopSettings.dispose()
    connections.stop()
    home.cancel()
    podcasts.cancel()
    tools.close()
    sink.stop()
    exiting = true
    downloadProgress.reset()
    clearTimeout(startupUpdateTimer)
    clearTimeout(reminderTimer)
    closeUpdateHistory()
    cancelUpdate()
    island?.close()
    switching?.finish(s.mini)
    trayMenu?.dispose()
    cancelSkip()
    abortProbe()
    query?.abort()
    activeLookup?.task.abort()
    chartPreview?.task.abort()
    catalogueQuery?.abort()
    creditQuery?.abort()
    videoQuery?.abort()
    if (lib) {
      lyricRequest?.abort()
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
      void lib.finish().then(() => {
        // A hidden or paused renderer can veto beforeunload after the tray
        // has gone. Only retire our own player windows, only after the last
        // library write. Browser login and external tools keep their guards.
        const players = [...windows.values()].filter(w => !w.isDestroyed())
        for (const win of players)
          if (!win.webContents.isDestroyed())
            win.webContents.once('will-prevent-unload', e => e.preventDefault())
        const deadline = setTimeout(() => {
          for (const win of players) if (!win.isDestroyed()) win.destroy()
          if (!BrowserWindow.getAllWindows().length) app.quit()
        }, 3500)
        deadline.unref()
        app.once('will-quit', () => clearTimeout(deadline))
      }, () => {
        console.error('无法保存曲库，请检查磁盘空间与写入权限')
      }).finally(() => {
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
      lib = new Library(profile, songs => { startupSongs = songs })
      s = lib.s
      const historyAccounts = () => lib.historyBook.setAccounts(installedSources, source => listener(source)?.user.id)
      historyAccounts()
      const stopHistoryAccounts = onListenerChange(() => {
        if (!exiting && historyAccounts()) {
          broadcast('state', s)
          lib.later()
        }
      })
      app.once('will-quit', stopHistoryAccounts)
      loadFoliaUsage(profile)
      restoreFoliaConnection()
      s.videoBackdropFile = await backgroundVideo.restore(profile)
      systemLanguage()
      app.on('browser-window-focus', () => {
        if (exiting || !s.prefs.languageSystem) return
        const previous = s.prefs.language
        systemLanguage()
        if (s.prefs.language !== previous) {
          trayActions()
          refresh()
        }
      })
      islandMemory = new IslandMemory(lib.bounds.island, data => {
        lib.bounds.island = data
        lib.later()
      }, status => {
        s.islandPosition = status
        if (!exiting) {
          broadcast('state', s)
          island?.layout()
        }
      })
      s.islandPosition = islandMemory.status
      lib.onSaveResult = ok => islandMemory.saved(ok)
      s.mixFolder = mixInstaller.name
      const inventory = mixInstaller.inventory().catch(() => undefined)
      queueEdits.reset(s,lib.queueSave)
      queueEdits.sync(s)
      lib.queueSave=queueEdits.save
      favorites = new Favorites(lib, () => {
        if (exiting) return
        trayMenu?.refresh()
        broadcast('state',s)
      })
      s.appVersion = app.getVersion()
      localLibrary = new LocalLibrary(lib, cache, refresh, search)
      s.startupGpu = renderGpu.active
      s.startupGpuOverride = renderGpu.override
      s.startupSmtc = mediaStartup.active
      s.mediaBackend = mediaStartup.active && s.prefs.nativeSmtc ? 'starting' : 'chromium'
      recorder.observe(s)
      s.home=home.view
      const [, mixFiles] = await Promise.all([podcasts.init(), inventory, cleanStreams])
      if (mixFiles) s.mixFiles = mixFiles
      s.podcasts = podcasts.view()
      if(podcasts.cleanup){
        await expireEpisodes(profile,s,lib.data,file=>shell.trashItem(file),()=>podcasts.cleanup)
        lib.later()
      }
      powerMonitor.on('suspend', () => tools.sleep.clock.suspend())
      powerMonitor.on('resume', () => tools.sleep.clock.resume())
      s.nativeOutput = process.platform === 'win32'
      s.softwareGraphics = app.commandLine.hasSwitch('disable-gpu') || !app.isHardwareAccelerationEnabled() ||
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
      // Earlier libraries classified every local manifest as a movie.
      const manifests = startupSongs.filter(
        (t) => t.format === 'M3U8' && t.video && t.path && !t.missing
      )
      const inspect = async (t: Local) => {
        const info = await localHlsInfo(t.path!).catch(() => undefined)
        if (!info || info.video || lib.data[t.id] !== t) return
        Object.assign(t, info)
        publishTrack(s, publicInfo(t))
      }
      const initial = active(s)
      if (initial?.format === 'M3U8' && lib.data[initial.id]?.path) await inspect(lib.data[initial.id])
      void (async () => {
        for (const track of manifests) {
          if (track.id !== initial?.id) await inspect(track)
        }
        if (manifests.length && !exiting) refresh()
      })()
      const legacyFiles = startupSongs.filter((t) => t.path && !t.filename)
      if (legacyFiles.length)
        void audit(legacyFiles).then(() => {
          for (const t of legacyFiles) if (lib.data[t.id] === t) publishTrack(s, publicInfo(t))
          refresh()
        })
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
                duration: track.duration || (!replacement ? s.duration : 0),
                replacement,
                quality: s.actualQuality
              }
            : undefined,
        () => windows.get('main')?.webContents,
        ()=>{
          if(exiting)return
          if(s.prefs.downloadAfter==='folder')void shell.openPath(lib.folder)
          if(s.prefs.downloadAfter==='notify'&&Notification.isSupported())
            new Notification({title:'LightMusic',body:s.prefs.language==='en'?'Download queue finished':'下载队列已结束'}).show()
        },
        process.env.LIGHTMUSIC_LEGACY_PROGRESS === '1' ? undefined : (job) => downloadProgress.update(job)
      )
      restoreCovers(startupSongs)
      startupSongs = []
      if(s.jobs.some(j=>j.state==='等待中'))setImmediate(()=>downloads.pump())
      localLibrary.sync()
      setupProtocol(
        root,
        cache,
        (id) => {
          if (warming?.id === id) return warming.track
          // A restored original is also served through its staged ID, including
          // subsequent range requests made by the promoted decoder.
          if (s.handoff === id) id = active(s)?.id || ''
          return replacement && active(s)?.id === id ? replacement : lib.data[id]
        },
        (id) => id.startsWith('local-')
          ? artwork(lib.data[id.slice(6)]?.localMatch?.cover)
          : id.startsWith('avatar-account-')
            ? sourceAccounts.avatar(id)
            : registeredCover(id) || avatars.get(id) || galleryArt.get(id) || sheetImage(id),
        (id) => {
          if (id && warming?.id === id) return playbackPrefs(warming.level)
          return id && (id === s.handoff || id === active(s)?.id) ? playbackPrefs(playbackLevel) : s.prefs
        },
        (id, track, label, via, lx, session, delivery) => {
          // The first response can arrive after the prepared deck takes over.
          if (s.transitionFrom != null && session === 'next-' + s.transitionFrom && id === active(s)?.id)
            session = String(s.session)
          if (session === 'next-' + s.session && id === s.next) {
            if (isSingleRepeat(s) && track !== (nextSource?.selected?.track ?? replacement ?? lib.data[id])) return
            nextQuality = { id, key: s.nextKey, session: s.session, label, via, lx }
            return
          }
          if (warming?.id === id && warming.track === track) {
            if (!warming.label || streamTier(label)) Object.assign(warming, { label, via, lx })
            if (warming.upgrade && belowPreference(label, preferredAudio(s.prefs))) warming.done(false)
            return
          }
          if (id === s.handoff) id = active(s)?.id || ''
          if (
            (session != null && session !== String(s.session)) ||
            (!label && !via && !lx && !s.lxPlayback && !delivery) ||
            active(s)?.id !== id ||
            (replacement || lib.data[id]) !== track ||
            (s.actualQuality === label &&
              s.biliDelivery === delivery &&
              s.embeddedSource === via &&
              s.lxPlayback?.used === lx?.used &&
              s.lxPlayback?.name === lx?.name &&
              s.lxPlayback?.httpStatus === lx?.httpStatus)
          )
            return
          s.lxPlayback = lx
          s.embeddedSource = via
          s.actualQuality = label
          s.biliDelivery = delivery
          if (belowPreference(label, preferredAudio(s.prefs)) && restoreAfterUpgrade()) return
          checkPlaybackQuality()
          if (
            label &&
            !replacement &&
            !track.video &&
            track.source &&
            s.tracks[id] &&
            (!via || via === track.source)
          ) {
            track.lastQuality = s.tracks[id].lastQuality = label
            trackChanged(s, id)
            lib.later()
          }
          broadcast('state', s)
        },
        (id, track, requestSession) => {
          if (requestSession === 'next-' + s.session && id === s.next) {
            const view = s.autoMix
            return (error) => {
              // A self-transition can be ready before the spare even opens.
              // Don't advertise a usable plan if that decoder failed to load.
              const repeat = isSingleRepeat(s)
              if (error && view && s.autoMix === view && (view.status === 'analyzing' || (repeat && view.status === 'ready')) &&
                  s.session === view.session && s.nextKey === view.key && id === s.next &&
                  (repeat && replacement ? replacement : lib.data[id]) === track) {
                view.status = 'preloadFailed'
                view.plan = undefined
                broadcast('state', s)
              }
            }
          }
          if (id === s.handoff) id = active(s)?.id || ''
          const session = s.session
          const probe = track.video && pendingProbe?.trackId === id ? pendingProbe : undefined
          return (e, timeout) => {
            if (e && probe && pendingProbe === probe) {
              const en = s.prefs.language === 'en'
              if (track.source === 'YY' && serviceError(e, timeout) === 'offline') {
                videoProbeIssue = en
                  ? 'YinYueTai video address unavailable. Playback unchanged.'
                  : '音悦台视频地址已失效，原播放状态已保留'
              } else if (
                track.source === 'LZ' ||
                (track.source === 'YY' && serviceError(e, timeout) === 'certificate') ||
                (e instanceof NotAvailable &&
                  (e.detail === 'video-address' || e.detail === 'yy-quality' || e.detail === 'migu-login'))
              ) {
                videoProbeIssue = mediaIssue(e, en, timeout)
              }
            }
            if (s.session !== session || active(s)?.id !== id || (replacement || lib.data[id]) !== track)
              return
            lastMediaError = e
              ? {
                  session,
                  reason: mediaIssue(e, s.prefs.language === 'en', timeout),
                  providerPlayer: e instanceof NotAvailable && ((track.source === 'ME' && e.detail === 'protected') ||
                    (track.source === 'XM' && e.detail === 'xm-player'))
                }
              : undefined
          }
        },
        audioCache,
        profile,
        (t, response, session, delivered) => autoMix.observe(t, response, session, s, delivered),
        (track, session) => {
          if (!s.nextKey || session !== 'next-' + s.session || track !== lib.data[s.next ?? ''] ||
              !s.prefs.autoSwitch || (!s.playing && !nextSource) || s.deferred || s.stopping || s.error) return
          return nextSource ??= new NextSource(s.session, s.nextKey, track, probeRecording)
        },
        source => sourceAccounts.startupCheck(source),
        (id, signal) => directoryArt.recover(id, signal),
        (id, req) => connections.streamSong(id, req),
        (id, session, job) => {
          const pending = styleDirector.status
          if (mePlayer || pending?.job !== job || pending?.session !== s.session || s.session !== session ||
              active(s)?.id !== id || privateMode(s) || s.privateTrack) return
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
      // Keep the first renderer out of the tray setup breakpoint. If startup
      // is paused after window creation, Chromium can stay on about:blank.
      if (debugSnapshot) {
        createTray()
        trayActions()
      }
      show('main')
      if (s.mediaBackend === 'starting') {
        nativeMedia = registerSystemMedia(() => s, action => void command(action), status => {
          if (exiting) return
          s.mediaBackend = status
          if (status === 'failed') {
            s.prefs.nativeSmtc = false
            s.smtcSaveFailed = !mediaStartup.sync(false)
            lib.later()
          }
          broadcast('state', s)
        })
      } else s.smtcSaveFailed = !mediaStartup.sync(s.prefs.nativeSmtc)
      sourceAccounts.restore()
      material()
      if (!debugSnapshot) createTray()
      desktopSettings.start()
      if (!debugSnapshot) trayActions()
      if (s.desktop) show('desktop')
      if (s.mini) show('mini')
      scheduleUpdateReminder()
      startupUpdateTimer = scheduleStartupCheck(app.isPackaged, process.env.LIGHTMUSIC_PROFILE, () => s.prefs, () => {
        const main = windows.get('main')
        if (!exiting && main && !main.isDestroyed()) void runUpdate(main, true)
      })
    })
    .catch((e) => {
      console.error(e)
      app.exit(1)
    })
}
