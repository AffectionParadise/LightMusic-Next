import { preferredAudio, streamTier, type AudioLevel } from '../shared/quality'
import { inspectSourceQuality } from '../core/sourceQuality'
import { belowPreference, choosePlayback } from '../core/playbackChoice'
import { editList, appendUnique } from '../core/lists'
import {
  app,
  nativeTheme,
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
import { isLyricFormat } from '../shared/lyricFiles'
import { join, dirname, extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import fs from 'node:fs'
import { z } from 'zod'
import { acknowledge, checkUpdate } from './updater'
import { commandSchema } from './commands'
import { subtitles } from '../core/subtitles'
import { empty, active, type Command, type Clock, type State } from '../shared/model'
import type { Local, LxPlayback } from '../shared/model'
import { fitWindow, mainBounds } from '../core/layout'
import { Failures } from '../core/failures'
import { readTags, editTags, displayLyrics, lyricText } from './work'
import { endpoints } from '../services/endpoints'
import { Output } from '../services/wasapi'
import { releaseStreams } from '../services/hls'
import { proxy, trimCache, cacheUsage } from './system'
import { desktopWindow } from './desktop'
import { deskHeight, deskTools, restoreDesk } from '../core/desktop'
import { dock } from './miniDock'
import { backgroundTest, present, testWindowOptions } from './testWindow'
import { playerSwitch } from './playerSwitch'
import { trayPanel } from './trayPanel'
import type { TrayAction, TrayView } from '../shared/tray'
let switching: ReturnType<typeof playerSwitch> | undefined
let trayMenu: ReturnType<typeof trayPanel> | undefined
import { miniActions } from '../shared/miniActions'
import { sheets, sheetImage } from '../services/sheets'
let desktopDock: ReturnType<typeof desktopWindow> | undefined
let miniDock: ReturnType<typeof dock> | undefined
import { recycle } from './recycle'
import { audit } from './audit'
import { sections, startPreferences } from '../core/behavior'
import { Order, entries, chooseQueue } from '../core/queue'
import { Library, publicInfo } from './library'
import { update } from './preferences'
import { configureLx, restoreLx } from './lx'
import { sidecar, readLyrics, lyricExtensions } from '../services/localLyrics'
import { scan, setupProtocol, convert, playbackStream } from './media'
import {
  alternativeBatches,
  alternatives,
  qualityLabel,
  lyrics,
  search,
  serviceError,
  mediaIssue
} from '../services/online'
import { tagOptions, clearTagCache } from '../services/recommendationTags'
import { discover, kinds, artwork } from '../services/discover'
import type { CommentEntry } from '../shared/comments'
import { createHash } from 'node:crypto'
import { entityKey, type Entity } from '../shared/model'
import { channels } from '../shared/sources'
import { entityPage } from '../services/otherCatalogue'
import { validPlaylistId, type PlaylistInfo } from '../shared/playlist'
import { validUserId } from '../shared/user'
import { userInfo } from '../services/userInfo'
import { validRadioId } from '../shared/radio'
import { radioInfo } from '../services/radioInfo'
import { artistInfo } from '../services/artistInfo'
import { isMusicHall } from '../shared/recommendations'
import { linkedVideo } from '../services/mvDetails'
import { missedPages, restoredPage } from '../core/appendPage'
import { validArtistId } from '../shared/artist'
import { playlistInfo } from '../services/playlistInfo'
import { sourcePage } from '../services/providers'
const summaryCache = new Map<string, { time: number; value: PlaylistInfo }>()
let summaryTask: { key: string; control: AbortController } | undefined
const browseCache = new Map<string, { time: number; value: Awaited<ReturnType<typeof discover>> }>()
async function browse(
  kind: Parameters<typeof discover>[0],
  term: string,
  page: number,
  signal: AbortSignal,
  source = 'NC',
  force = false,
  category = ''
) {
  signal.throwIfAborted()
  const key = JSON.stringify([source, kind, term, page, category])
  if (force) browseCache.delete(key)
  const hit = browseCache.get(key)
  if (hit && Date.now() - hit.time < 120000) return hit.value
  const value = await discover(kind, term, page, signal, source, force, category).catch((e) => {
    throw Error('catalog-' + serviceError(e, signal.aborted))
  })
  if (
    !signal.aborted &&
    !value.failed?.length &&
    (value.items.length || value.songs.length || value.notes?.length || value.photos?.length)
  ) {
    if (browseCache.size >= 30) browseCache.delete(browseCache.keys().next().value!)
    browseCache.set(key, { time: Date.now(), value })
  }
  return value
}
import { picture, scenes, type Scene } from '../shared/appearance'
import { sound, resetTrackEffects } from '../shared/effects'
import { Downloads } from './downloads'
import { loadThemeFolders, loadTheme, saveTheme } from './themes'
import catalog from '../shared/catalog.json'

const root = app.isPackaged ? join(process.resourcesPath, 'assets') : join(app.getAppPath(), 'resources')
const iconFile = fs.readFileSync(join(root, 'logo.ico'))
const icon =
    process.platform === 'win32'
      ? join(root, 'logo.ico')
      : nativeImage.createFromBuffer(iconFile.subarray(iconFile.readUInt32LE(18))),
  dir = dirname(fileURLToPath(import.meta.url))
const portable = join(dirname(process.execPath), 'LightMusic Data')
let profile = join(app.getPath('appData'), 'LightMusic-Electron')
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
const cache = join(profile, 'media-cache')
fs.mkdirSync(cache, { recursive: true })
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
let exiting = false,
  tray: Tray | undefined,
  lib: Library,
  s: State = empty(),
  downloads: Downloads
let previous: State['queue'] | undefined,
  query: AbortController | undefined,
  catalogueQuery: AbortController | undefined,
  videoQuery: AbortController | undefined
const order = new Order()
const failures = new Failures()
const entities = new Map<string, Entity>(),
  art = new Map<string, string>()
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
const avatars = new Map<string, string>()
function prepareAvatars(rows: CommentEntry[]): CommentEntry[] {
  return rows.map((row) => {
    let avatar: string | undefined
    if (row.avatar) {
      const key = 'avatar-' + createHash('sha256').update(row.avatar).digest('hex')
      avatars.delete(key)
      if (avatars.size >= 1024) avatars.delete(avatars.keys().next().value!)
      avatars.set(key, row.avatar)
      avatar = 'light://art/' + key
    }
    return { ...row, avatar, replies: prepareAvatars(row.replies) }
  })
}
function cover(item: Entity) {
  const key = entityKey(item)
  const url = artwork(item.image)
  if (url) art.set('tile-' + key, url)
  entities.set(key, item)
}
function registerCover(t: import('../shared/model').Local) {
  const url = artwork(t.remote?.albumThumbUrl, t.video) || (t.video && artwork(t.remote?.coverImgUrl, true))
  if (!url) return
  art.set(t.id, url)
  t.cover = 'light://art/' + t.id
}
// Upgrade pre-existing libraries in small batches, without replacing edited tags.
async function restoreAudioMetadata() {
  const cached = new Set(await fs.promises.readdir(cache))
  const missingCover = (t: Local) =>
    !!t.path &&
    /\.m4a$/i.test(t.path) &&
    ((!t.coverChecked && !t.cover) ||
      (t.cover?.startsWith('light://cover/') && !cached.has(t.cover.slice('light://cover/'.length))))
  const pending = Object.values(lib.data).filter(
    (t): t is Local & { path: string } =>
      !!t.path &&
      !t.remote &&
      !t.video &&
      !t.missing &&
      (missingCover(t) ||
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
      if (s.tracks[t.id]) s.tracks[t.id] = publicInfo(t)
      changed = true
    }
    if (changed) refresh()
    else if (tracks.length) lib.later()
  }
}
function restoreCovers() {
  void restoreAudioMetadata().catch((e) => console.warn('Audio metadata scan failed', e))
  for (const item of s.favorites) cover(item)
  for (const t of Object.values(lib.data)) {
    if (!t.remote) continue
    registerCover(t)
    if (s.tracks[t.id]) s.tracks[t.id].cover = t.cover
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
function broadcast(channel: string, value: unknown, aux = false) {
  for (const [role, w] of windows)
    if (!w.isDestroyed() && (!aux || role !== 'main') && (role === 'main' || w.isVisible()))
      w.webContents.send(channel, value)
}
const sink = new Output(
  root,
  cache,
  () => {
    s.prefs.output = 'browser'
    s.outputInfo = ''
    fail(
      s.prefs.language === 'en'
        ? 'Could not open WASAPI. Switched to shared playback.'
        : '设备协商失败，已回退到系统共享输出'
    )
  },
  (info) => {
    s.outputInfo = info
    broadcast('state', s)
  }
)
function refresh() {
  if (!s.playing || s.prefs.output === 'browser') {
    sink.stop()
    s.outputInfo = ''
  }
  const desk = windows.get('desktop')
  if (desk && s.desktop && !desk.isDestroyed()) {
    if (s.prefs.hideDeskVideo && active(s)?.video) desk.hide()
    else if (!desk.isVisible()) present(desk, 'inactive')
  }
  trayMenu?.refresh()
  s.canUndo = !!previous
  const next = order.peek(s.queue, s.current, s.prefs.mode, 1, true)
  s.next = s.queue.find((x) => x.key === next)?.id
  broadcast('state', s)
  lib.later()
}
function fail(msg: string) {
  s.error = msg
  refresh()
}
function fit(role: 'main' | 'mini', box = lib.bounds[role]) {
  return fitWindow(
    box,
    screen.getPrimaryDisplay().workArea,
    screen.getAllDisplays().map((d) => d.workArea),
    role === 'main' ? 690 : role === 'mini' ? 340 : 320,
    role === 'main' ? 490 : 88,
    role !== 'main'
  )
}
function rescueWindows() {
  for (const [role, w] of windows) {
    if (w.isDestroyed() || w.isMaximized() || w.isFullScreen()) continue
    if (role === 'mini') {
      miniDock?.reset()
      continue
    }
    if (role === 'desktop') {
      desktopDock?.restore()
      continue
    }
    const bounds = fit(role, w.getNormalBounds())
    if (bounds) w.setBounds(bounds)
  }
}
function material() {
  const w = windows.get('main')
  if (!w) return
  s.materialActive = false
  if (process.platform !== 'win32') return
  try {
    const kind = s.prefs.material === 'mica' ? 'mica' : s.prefs.material === 'acrylic' ? 'acrylic' : 'none'
    w.setBackgroundMaterial(kind)
    s.materialActive = kind !== 'none' && Number(process.getSystemVersion().split('.')[2]) >= 22621
    w.setBackgroundColor(s.materialActive ? '#00000000' : '#101927')
  } catch {
    s.materialActive = false
  }
}
function show(role: Role) {
  const old = windows.get(role)
  if (old) {
    if (role === 'desktop') {
      if (!(s.prefs.hideDeskVideo && active(s)?.video)) present(old, 'inactive')
      return old
    }
    present(old, 'focus')
    return old
  }
  const desk = role === 'desktop',
    main = role === 'main',
    bounds = screen.getPrimaryDisplay().workArea
  const reading = desk ? restoreDesk(bounds, deskHeight(s.prefs)) : undefined
  const initial = mainBounds(s.prefs.windowSize, bounds)
  const width = reading?.width ?? (main ? initial.width : Math.min(bounds.width, s.prefs.miniWidth)),
    height = reading ? reading.height + deskTools : main ? initial.height : 88
  const w = new BrowserWindow({
    hasShadow: !desk && s.prefs.shadow,
    maximizable: main,
    frame: false,
    show: false,
    width,
    height,
    icon,
    title: '轻音 LightMusic',
    minWidth: main ? 690 : role === 'mini' ? 340 : 1,
    maxWidth: role === 'mini' ? 640 : undefined,
    minHeight: main ? 490 : desk ? 1 : height,
    maxHeight: role === 'mini' ? height : undefined,
    transparent: desk,
    backgroundColor: desk ? '#00000000' : '#101927',
    skipTaskbar: desk,
    alwaysOnTop: (desk ? s.prefs.deskTop : false) || (role === 'mini' && s.prefs.miniTop),
    ...testWindowOptions,
    ...(desk ? { thickFrame: false } : main && !s.prefs.rememberWindow ? {} : fit(role)),
    webPreferences: {
      preload: join(dir, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      backgroundThrottling: !main
    }
  })
  windows.set(role, w)
  if (main) {
    // Audio keeps running with background throttling disabled, so document.hidden
    // alone does not tell the spectrum when to stop rendering.
    const visibility = () => w.webContents.send('main-visible', w.isVisible() && !w.isMinimized())
    w.on('hide', visibility)
    w.on('show', visibility)
    w.on('minimize', visibility)
    w.on('restore', visibility)
    w.webContents.on('did-finish-load', visibility)
  }
  if (role === 'mini')
    miniDock = dock(
      w,
      () => s.prefs,
      (b, a) => {
        lib.bounds.mini = b
        Object.assign(s.prefs, a)
        refresh()
      }
    )
  const remember = () => {
    if (role !== 'main') return
    if (exiting || w.isDestroyed() || w.isMinimized() || w.isFullScreen() || w.isMaximized()) return
    lib.bounds[role] = w.getNormalBounds()
    lib.later()
  }
  w.on('moved', remember)
  w.on('resized', remember)
  if (desk) {
    desktopDock = desktopWindow(
      w,
      () => windows.get('main'),
      () => s.prefs,
      () => lib.bounds.desktop,
      (b) => {
        lib.bounds.desktop = b
        lib.later()
      }
    )
  }
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.webContents.on('will-navigate', (e) => e.preventDefault())
  w.webContents.on('will-attach-webview', (e) => e.preventDefault())
  w.on('close', (e) => {
    if (exiting) return
    e.preventDefault()
    if (main) void closeMain()
    else toggleWindow(role)
  })
  w.on('closed', () => {
    if (main) sink.stop()
    if (role === 'mini') {
      switching?.finish(false)
      switching = undefined
      miniDock = undefined
    }
    if (desk) desktopDock = undefined
    windows.delete(role)
  })
  if (main) w.webContents.on('render-process-gone', () => sink.stop())
  w.once('ready-to-show', () => {
    if (desk && process.platform === 'darwin')
      w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    if (main) acknowledge(w)
    if (role === 'mini' && miniDock) {
      const player = windows.get('main')!
      switching = playerSwitch(player, w, miniDock.shift)
      if (s.mini) switching.switchTo(true, s.prefs.reduce)
      return
    }
    if (
      main
        ? !s.mini && !(tray && s.prefs.startup === 'tray')
        : s[role as 'mini' | 'desktop'] && !(desk && s.prefs.hideDeskVideo && active(s)?.video)
    ) {
      present(w, desk ? 'inactive' : 'normal')
    }
  })
  void w.loadURL(base + '#' + role)
  return w
}
function toggleWindow(role: 'mini' | 'desktop') {
  s[role] = !s[role]
  if (role === 'mini') {
    // Leave the main window painted until the first mini frame is ready.
    if (switching) switching.switchTo(s.mini, s.prefs.reduce)
    else if (!s.mini) show('main')
    else if (!windows.has('mini')) show('mini')
  } else if (s.desktop) show('desktop')
  else windows.get('desktop')?.hide()
  refresh()
}
function bring() {
  if (s.mini) toggleWindow('mini')
  else {
    const w = show('main')
    if (w.isMinimized()) w.restore()
  }
}
function traySnapshot(): TrayView {
  const { prefs: p } = s
  const t = active(s)
  const id = p.followOS ? (s.dark ? 'default' : 'day') : p.theme
  const theme =
    catalog.themes.find((x) => x.id === id) || s.themes.find((x) => x.id === id) || catalog.themes[0]
  return {
    track: t && { id: t.id, title: t.title, artist: t.artist, cover: t.cover },
    playing: s.playing,
    available: !!(s.queue.length || s.lists[0]?.ids.length),
    liked: !!t && !!s.lists.find((l) => l.id === 'liked')?.ids.includes(t.id),
    desktop: s.desktop,
    uiFont: p.uiFont,
    locked: p.lock,
    mini: s.mini,
    en: p.language === 'en',
    reduce: p.reduce,
    background: theme.background,
    foreground: theme.colors.textPrimary,
    accent: theme.colors.accent
  }
}
function trayCommand(action: TrayAction) {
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
  const en = s.prefs.language === 'en'
  return Menu.buildFromTemplate([
    { label: en ? 'Open LightMusic' : '打开轻音', click: bring },
    { type: 'separator' },
    { label: en ? 'Play / Pause' : '播放 / 暂停', click: toggle },
    { label: en ? 'Previous' : '上一首', click: () => move(-1) },
    { label: en ? 'Next' : '下一首', click: () => move() },
    { type: 'separator' },
    { label: en ? 'Mini player' : '迷你模式', click: () => toggleWindow('mini') },
    { label: en ? 'Desktop lyrics' : '桌面歌词', click: () => toggleWindow('desktop') },
    { label: en ? 'Unlock lyrics' : '解锁桌面歌词', click: () => void command({ type: 'unlock' }) },
    { label: en ? 'Recenter lyrics' : '移回桌面歌词', click: () => void command({ type: 'recenter' }) },
    { type: 'separator' },
    { label: en ? 'Settings' : '设置', click: () => trayCommand('settings') },
    { label: en ? 'Quit' : '退出', click: () => app.quit() }
  ])
}
function trayActions() {
  if (!tray) return
  tray.setToolTip(s.prefs.language === 'en' ? 'LightMusic' : '轻音 LightMusic')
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
  } else windows.get('main')?.hide()
}
function closeMain() {
  const action = s.prefs.close
  if (action === 'exit' || action === 'mini' || (action === 'hide' && tray)) return finishClose(action)
  const main = windows.get('main')
  if (!main || main.isDestroyed() || main.webContents.isCrashed()) return app.quit()
  if (!main.isVisible() || main.isMinimized()) bring()
  main.webContents.send('close-request', !!tray)
}
let lastMediaError: { session: number; reason: string } | undefined
const currentMediaError = () => (lastMediaError?.session === s.session ? lastMediaError.reason : '')
let replacement: Local | undefined, lookup: AbortController | undefined
// A byte-range probe may succeed even if the decoder's next request fails.
// Keep failed versions out of automatic retries until the queue item changes.
const failedVersions = new Set<string>()
type SourceMenu = { token: string; session: number; control: AbortController; choices: Local[] }
let sourceMenu: SourceMenu | undefined

// A quality check is optional. It must never turn a working stream into a
// playback failure, override a manual choice, or loop after restoring the original.
let startedSession = -1,
  checkedSession = -1,
  upgradedSession = -1
let upgradeTask: AbortController | undefined
let manualSource = false
let manualQuality: AudioLevel | undefined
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
function warmTrack(track: Local, signal: AbortSignal, upgrade: boolean, level?: AudioLevel) {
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
    main.send('warm-audio', { id, session })
  })
}

function inspectSource(menu: SourceMenu, track: Local) {
  const signal = AbortSignal.any([menu.control.signal, AbortSignal.timeout(15000)])
  return inspectSourceQuality(track.source, signal, async (level, attempt) => {
    const response = await playbackStream(track, 'bytes=0-16383', attempt, playbackPrefs(level))
    try {
      return qualityLabel(track, response)
    } finally {
      await response.body?.cancel().catch(() => {})
    }
  })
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
    !s.playing ||
    s.session !== startedSession ||
    checkedSession === s.session ||
    replacement ||
    manualSource ||
    sourceMenu ||
    !t?.source ||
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
async function findSources(session: number, token: string, currentOnly: boolean) {
  const t = active(s)
  if (!t?.source || t.video || session !== s.session) return []
  upgradeTask?.abort()
  cancelSourceMenu()
  const menu: SourceMenu = { token, session, control: new AbortController(), choices: [] }
  sourceMenu = menu
  if (currentOnly) return []
  const signal = AbortSignal.any([menu.control.signal, AbortSignal.timeout(11500)])
  const matches = await alternatives(t, signal, true)
  if (sourceMenu !== menu || s.session !== session) return []
  menu.choices = matches.filter((item) => item.id !== replacement?.id)
  return menu.choices.map(publicInfo)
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
  const cancelled = () => task.signal.aborted || menu?.control.signal.aborted || session !== s.session
  try {
    const signals = [task.signal, AbortSignal.timeout(automatic ? 11000 : s.prefs.mediaTimeout * 1000)]
    if (menu) signals.push(menu.control.signal)
    const signal = AbortSignal.any(signals)
    if (automatic && replacement) failedVersions.add(replacement.id)
    const prefs = playbackPrefs(choice?.quality)
    const batches = chosen ? [[chosen]] : alternativeBatches(t, signal, upgrade ? 'upgrade' : 'automatic')
    for await (const candidates of batches) {
      if (cancelled() || (automatic && !s.playing)) return automatic ? '' : expired
      // For a running track the second decoder performs the validation itself.
      // Avoid another probe in front of the user's choice.
      const manualHandoff = !!choice && s.playing && startedSession === session && !s.deferred && !s.error
      const candidate = manualHandoff
        ? chosen
        : await choosePlayback(
            automatic ? candidates.filter((c) => !failedVersions.has(c.id)) : candidates,
            preferredAudio(prefs),
            signal,
            async (item, group) => {
              const probeMs = item.source === 'QQ' && s.prefs.javaResolvers ? 6500 : 3500
              const probe = automatic ? AbortSignal.any([group, AbortSignal.timeout(probeMs)]) : group
              try {
                const r = await playbackStream(item, 'bytes=0-1023', probe, prefs)
                const label = qualityLabel(item, r)
                await r.body?.cancel().catch(() => {})
                return label
              } catch (error) {
                if (request === 'failure' && !group.aborted && !cancelled()) failedVersions.add(item.id)
                throw error
              }
            },
            upgrade
          )
      if (cancelled() || (automatic ? !s.playing : signal.aborted)) return automatic ? '' : expired
      if (!candidate) {
        signal.throwIfAborted()
        continue
      }
      if (upgrade && (!s.prefs.autoUpgrade || !belowPreference(s.actualQuality, preferredAudio(s.prefs))))
        return ''
      const stage =
        upgrade || manualHandoff
          ? await warmTrack(candidate, upgrade ? task.signal : signal, upgrade, choice?.quality)
          : undefined
      if (upgrade && (!stage || cancelled())) return ''
      if (manualHandoff && (!stage || cancelled())) {
        if (menu !== sourceMenu || session !== s.session) return expired
        if (task.signal.aborted)
          return en ? 'Switch cancelled. Playback unchanged.' : '换源已取消，当前播放未变'
        return en ? 'Could not prepare this source. Playback unchanged.' : '新音源未能就绪，已保留当前播放'
      }
      const original = candidate.id === t.id
      cancelSkip()
      cancelSourceMenu()
      if (!automatic) failedVersions.clear()
      manualSource = !automatic
      manualQuality = choice?.quality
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
      if (!stage) s.session++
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
  }
  if (upgrade) return ''
  if (cancelled()) return automatic ? '' : expired
  if (!automatic)
    return en ? 'This version is unavailable. Try another source.' : '该版本暂时无法播放，请选择其他音源'
  if (automatic && s.playing)
    playbackFailure(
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
let pendingMv: AbortController | undefined
function abortProbe() {
  pendingMv?.abort()
  pendingMv = undefined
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
    interrupted = { queue: s.queue.slice(), current: s.current, time: s.time, playing }
}
function playbackFailure(reason: string) {
  if (failureTimer) return
  const session = s.session
  s.playing = false
  fail(reason)
  if (!s.prefs.skipFailed || s.queue.length < 2 || [100, 101].includes(s.prefs.mode)) return
  failureTimer = setTimeout(() => {
    failureTimer = undefined
    if (s.session !== session || !s.error || s.playing || !s.prefs.skipFailed || pendingProbe) return
    const next = failures.next(s.queue, s.current, s.prefs.mode, order, s.prefs.skipLimit)
    if (!next) return
    const item = s.queue.find((e) => e.key === next)
    if (item && s.tracks[item.id]?.video) {
      void advanceVideo(next, true)
      return
    }
    select(next, true, 0, true)
    refresh()
  }, 2000)
}
let manualLyricSession = -1
function select(key: string, play = true, time = 0, afterFailure = false) {
  sink.stop()
  s.outputInfo = ''
  releaseStreams()
  abortProbe()
  cancelSkip()
  if (!afterFailure) failures.reset()
  lookup?.abort()
  cancelSourceMenu()
  replacement = undefined
  s.handoff = undefined
  manualSource = false
  manualQuality = undefined
  failedVersions.clear()
  s.actualSource = undefined
  s.actualRecording = undefined
  s.embeddedSource = undefined
  s.lxPlayback = undefined
  s.actualQuality = undefined
  const t = lib.data[s.queue.find((e) => e.key === key)?.id ?? '']
  if (!s.prefs.keepEffects && t && !t.video && key !== s.current && s.current) resetTrackEffects(s.prefs)
  const session = ++s.session
  s.deferred = !!t?.remote && !play
  const same = key === s.current && s.lines.length > 0 && play
  Object.assign(s, {
    current: t ? key : '',
    cues: same ? s.cues : [],
    lines: same ? s.lines : [],
    time,
    duration: t?.duration || 0,
    playing: !!t && play,
    error: ''
  })
  if (!same) displayLyrics(s, refresh, {})
  if (!t || s.deferred) return
  void (async () => {
    const raw = t.path ? await sidecar(t.path) : undefined
    const l = t.remote ? await lyrics(t).catch(() => null) : undefined
    if (session !== s.session || session === manualLyricSession || (s.handoff && s.lines.length)) return
    displayLyrics(s, refresh, {
      lyric: raw?.lyric || l?.lyric || t.lyric,
      voices: (raw ?? l)?.voices,
      rawTtml: (raw ?? l)?.rawTtml,
      sourceText: (raw ?? l)?.sourceText,
      format: (raw ?? l)?.format,
      translation: raw?.translation || l?.translation || t.translation,
      roman: raw?.roman || l?.roman
    })
    refresh()
  })()
}
let interrupted: { queue: State['queue']; current: string; time: number; playing: boolean } | undefined
function finishVideo() {
  if (!active(s)?.video) return
  const before = interrupted
  interrupted = undefined
  if (before) {
    s.queue = before.queue
    order.reset(before.current)
    select(before.current, before.playing && s.prefs.resumeVideo, before.time)
  } else {
    select('')
  }
  refresh()
}
async function advanceVideo(key: string, auto: boolean) {
  const session = s.session
  const start = s.queue.findIndex((e) => e.key === key)
  if (start < 0) return
  const list = s.queue.slice(start).filter((e) => s.tracks[e.id]?.video)
  const max = auto && s.prefs.videoMode === 'next' && s.prefs.skipFailed ? 1 + s.prefs.skipLimit : 1
  for (const item of list.slice(0, max)) {
    const ok = await prepareVideo(item.id)
    if (ok === undefined || session !== s.session || !s.queue.some((e) => e.key === item.key)) return
    if (!ok) continue
    rememberMusic(!auto && s.playing)
    select(item.key)
    order.reset(item.key)
    refresh()
    return
  }
  if (!auto) return unavailableVideo()
  s.playing = false
  fail(s.prefs.language === 'en' ? 'No playable video found' : '没有可继续播放的视频')
}
function move(step = 1, auto = false) {
  cancelSkip()
  abortProbe()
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
    s.playing = false
    refresh()
    return
  }
  const key = order.peek(s.queue, s.current, s.prefs.mode, step, auto)
  if (!key) {
    s.playing = false
    refresh()
    return
  }
  const target = s.queue.find((e) => e.key === key)
  if (target && s.tracks[target.id]?.video && key !== s.current) {
    return advanceVideo(key, auto)
  }
  if (target && !s.tracks[target.id]?.video) interrupted = undefined
  if (!(auto && s.prefs.mode === 101)) order.accept(key, step, s.queue.length)
  select(key)
  refresh()
}
function toggle() {
  abortProbe()
  cancelSkip()
  lookup?.abort()
  if (!active(s)) {
    if (!s.queue.length) s.queue = entries(s.lists[0].ids)
    select(s.queue[0]?.key || '')
  } else if (s.deferred && replacement && !s.error) {
    // A quality edit while paused must resume the manually chosen recording.
    s.deferred = false
    s.playing = true
    s.session++
  } else if (s.error || s.deferred) select(s.current, true, s.time)
  else s.playing = !s.playing
  if (!s.playing && upgradeTask) checkedSession = -1
  if (s.playing) checkPlaybackQuality()
  refresh()
}
async function importFiles(paths: string[], listId = 'local') {
  if (!paths.length) return ''
  const en = s.prefs.language === 'en'
  const list = s.lists.find((l) => l.id === listId)
  const missing = en ? 'Playlist unavailable' : '歌单不可用'
  if (!list) return missing
  const tracks = await scan(paths, s.prefs, cache)
  if (!s.lists.includes(list)) return missing
  lib.add(tracks)
  const old = list.ids.length
  list.ids = appendUnique(
    list.ids,
    tracks.map((t) => t.id)
  )
  const n = list.ids.length - old
  refresh()
  if (en) return n ? 'Added ' + n + ' tracks' : tracks.length ? 'Updated existing tracks' : 'No media found'
  return n ? '已添加 ' + n + ' 首曲目' : tracks.length ? '曲目已存在，已更新信息' : '没有可导入的音乐'
}
function applyTheme(id: string) {
  if (![...catalog.themes, ...s.themes].some((x) => x.id === id) || s.themeArchive.includes(id))
    id = 'default'
  s.prefs.theme = id
  s.themeRecent = [id, ...s.themeRecent.filter((i) => i !== id)].slice(0, 10)
}
function checkpoint() {
  previous = s.queue.slice()
}
let downloadRequest = 0
async function command(c: Command, fromDownload = false): Promise<string> {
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
      pendingMv = controller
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
      if (pendingMv === controller) pendingMv = undefined
    }
  }
  if (c.type === 'manageJobs' || c.type === 'clearJobs' || c.type === 'retryJobs') {
    const action = c.type === 'manageJobs' ? c.action : c.type === 'clearJobs' ? 'remove' : 'retry'
    const ids = c.type === 'manageJobs' && c.jobIds ? new Set(c.jobIds) : undefined
    const selected = s.jobs.filter((j) => (!ids || ids.has(j.id)) && acceptsJob(j, action))
    if (!selected.length) return ''
    if (!ids || selected.length > 1 || action === 'remove') {
      const en = s.prefs.language === 'en'
      const label = {
        remove: en ? 'Remove records' : '移除记录',
        retry: en ? 'Retry' : '重试',
        cancel: en ? 'Cancel downloads' : '取消下载'
      }[action]
      const response = await dialog.showMessageBox(main, {
        type: 'question',
        message: label + ' (' + selected.length + ')',
        buttons: [en ? 'Back' : '返回', label],
        cancelId: 0,
        defaultId: 0,
        detail:
          action === 'remove'
            ? en
              ? 'Files on disk will be kept.'
              : '只移除下载记录，磁盘上的文件会保留。'
            : action === 'cancel'
              ? en
                ? 'Retrying starts from the beginning.'
                : '取消后可以从头重新下载。'
              : en
                ? 'Retry interrupted and failed downloads.'
                : '重试已中断或失败的任务。'
      })
      if (response.response !== 1) return ''
    }
    downloads.batch(action, selected)
    refresh()
    return ''
  }
  if (c.type === 'recycle') {
    const message = await recycle(main, lib, c.ids)
    refresh()
    return message
  }
  if (c.type === 'tags') {
    const playing = active(s)?.id
    const before = playing && lib.data[playing]
    const message = await editTags(lib, c.ids, c.patch, cache)
    const t = playing ? lib.data[playing] : undefined
    if (t?.path && t !== before && c.patch.lyrics !== undefined) {
      const raw = await sidecar(t.path)
      if (active(s)?.id === playing)
        displayLyrics(s, refresh, raw || { lyric: t.lyric, translation: t.translation })
    }
    refresh()
    return message
  }
  if (c.type === 'listEdit') {
    const list = s.lists.find((l) => l.id === c.id)
    if (!list) return ''
    const en = s.prefs.language === 'en'
    const { sort, desc } = s.prefs
    if (c.action === 'clear' || c.action === 'reverse' || c.action === 'dedupe') {
      const verb = {
        clear: en ? 'Clear' : '清空',
        reverse: en ? 'Reverse' : '倒序',
        dedupe: en ? 'Remove duplicates from' : '去重'
      }[c.action]
      const { response } = await dialog.showMessageBox(main, {
        type: 'question',
        buttons: [en ? 'Cancel' : '取消', verb],
        defaultId: 0,
        cancelId: 0,
        message:
          verb +
          ' “' +
          (list.id === 'liked' ? (en ? 'Favorite songs' : '收藏的歌曲') : list.title) +
          '”' +
          (en ? '?' : '？'),
        detail: en ? 'This only changes the playlist. Files are kept.' : '仅调整歌单，磁盘上的文件会保留。'
      })
      if (response !== 1) return ''
    }
    const updated = editList(list.ids, c, s.tracks, sort, desc)
    if (!s.lists.includes(list) || !updated || s.prefs.sort !== sort || s.prefs.desc !== desc)
      return en ? 'Playlist changed. Try again.' : '列表已变化，请重试'
    list.ids = updated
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
      if (video) {
        const ready = await prepareVideo(target)
        if (!ready) return ready === false ? unavailableVideo() : ''
        rememberMusic()
      } else interrupted = undefined
      previous = undefined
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
      s.queue = selected.queue
      order.reset(selected.key)
      select(selected.key)
    } else if (c.type === 'append' || c.type === 'insert') {
      previous = undefined
      const next = entries(ids),
        i = s.queue.findIndex((e) => e.key === s.current) + 1
      if (c.type === 'insert') {
        s.queue.splice(i, 0, ...next)
        order.reset(
          s.current,
          next.map((x) => x.key)
        )
      } else {
        s.queue.push(...next)
        order.reset(s.current)
      }
    } else if (c.type === 'like') {
      const liked = s.lists.find((l) => l.id === 'liked')!
      liked.ids = ids.every((x) => liked.ids.includes(x))
        ? liked.ids.filter((x) => !ids.includes(x))
        : [...new Set([...liked.ids, ...ids])]
    } else if (c.type === 'remove') {
      if (list) list.ids = list.ids.filter((x) => !ids.includes(x))
      if (c.list === 'history') s.history = s.history.filter((x) => !ids.includes(x))
    } else if (c.type === 'addTo' && list) list.ids = appendUnique(list.ids, ids)
    else if (c.type === 'unqueue') {
      checkpoint()
      s.queue = s.queue.filter((x) => !c.ids.includes(x.key))
    } else if (c.type === 'reorder') {
      const byKey = new Map(s.queue.map((e) => [e.key, e]))
      if (
        c.ids.length === s.queue.length &&
        new Set(c.ids).size === s.queue.length &&
        c.ids.every((k) => byKey.has(k))
      ) {
        checkpoint()
        s.queue = c.ids.map((k) => byKey.get(k)!)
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
      case 'toggle':
        toggle()
        return ''
      case 'select':
        if (s.queue.some((e) => e.key === c.id)) {
          if (s.tracks[s.queue.find((e) => e.key === c.id)!.id]?.video) {
            return (await advanceVideo(c.id, false)) || ''
          }
          interrupted = undefined
          order.reset(c.id)
          select(c.id)
        }
        break
      case 'lyricText':
        return c.session === s.session && s.lines.length ? lyricText() : ''
      case 'seek':
        if (c.session === s.session && Number.isFinite(c.time) && s.duration > 0) {
          if (sourceMenu) lookup?.abort()
          else upgradeTask?.abort()
          s.time = Math.min(s.duration, Math.max(0, c.time))
          main.webContents.send('seek', { time: s.time, session: s.session })
        }
        break
      case 'settings': {
        const audioQuality = preferredAudio(s.prefs)
        const autoUpgrade = s.prefs.autoUpgrade
        const mode = s.prefs.mode,
          quality = s.prefs.mvQuality
        const previousProxy = s.prefs.proxy,
          oldStyle = s.prefs.style
        const routing = () =>
          [
            s.prefs.output,
            s.prefs.autoRate,
            s.prefs.rate,
            s.prefs.depth,
            s.prefs.nativeDevice,
            s.prefs.resampleQuality,
            s.prefs.lowLatency
          ].join('/')
        const oldOutput = routing()
        const previousSize = s.prefs.windowSize
        update(s.prefs, c.patch)
        if (!s.nativeOutput) s.prefs.output = 'browser'
        if (s.prefs.windowSize !== previousSize) {
          const main = windows.get('main')
          if (main && !main.isDestroyed() && !main.isFullScreen()) {
            if (main.isMaximized()) main.unmaximize()
            const current = main.getNormalBounds()
            const area = screen.getDisplayMatching(current).workArea
            main.setBounds(mainBounds(s.prefs.windowSize, area, current))
            lib.bounds.main = main.getNormalBounds()
          }
        }
        if (
          ['miniEdge', 'miniPosition', 'miniWidth', 'miniHide'].some((key) => Object.hasOwn(c.patch, key))
        )
          miniDock?.reset()
        if (!s.prefs.skipFailed) cancelSkip()
        if (s.prefs.style !== oldStyle)
          s.styleRecent = [s.prefs.style, ...s.styleRecent.filter((x) => x !== s.prefs.style)].slice(0, 4)
        if ('searchLimit' in c.patch) {
          s.searches = s.searches.slice(0, s.prefs.searchLimit)
          for (const key of sections)
            if (s.catalogSearches[key])
              s.catalogSearches[key] = s.catalogSearches[key].slice(0, s.prefs.searchLimit)
        }
        if ('shadow' in c.patch) for (const w of windows.values()) w.setHasShadow(s.prefs.shadow)
        if (routing() !== oldOutput) {
          sink.stop()
          s.outputInfo = ''
        }
        if ('material' in c.patch) material()
        if ('language' in c.patch) trayActions()
        if (s.scenes.home && ('blur' in c.patch || 'shade' in c.patch)) {
          if ('blur' in c.patch) s.scenes.home.blur = s.prefs.blur
          if ('shade' in c.patch) s.scenes.home.shade = s.prefs.shade
        }
        if (previousProxy !== s.prefs.proxy) {
          proxy(s.prefs.proxy)
          summaryTask?.control.abort()
          summaryCache.clear()
          browseCache.clear()
        }
        if ('script' in c.patch || 'romaji' in c.patch || 'traditionalLyric' in c.patch)
          displayLyrics(s, refresh)
        if (c.patch.theme) applyTheme(s.prefs.theme)
        if ('concurrency' in c.patch) downloads.pump()
        if (audioQuality !== preferredAudio(s.prefs) && active(s)?.source && !active(s)?.video) {
          // Reopen the same recording, including any manually selected replacement.
          cancelSourceMenu()
          cancelSkip()
          lookup?.abort()
          sink.stop()
          s.outputInfo = ''
          s.handoff = undefined
          manualQuality = undefined
          s.actualQuality = undefined
          s.embeddedSource = undefined
          s.lxPlayback = undefined
          s.session++
          s.deferred = !s.playing
        }
        if (autoUpgrade !== s.prefs.autoUpgrade) {
          upgradeTask?.abort()
          checkedSession = -1
          checkPlaybackQuality()
        }
        if (quality !== s.prefs.mvQuality && active(s)?.video && active(s)?.source) {
          const cues = s.cues
          select(s.current, s.playing, s.time)
          // Explicit quality changes must reload the paused video to preserve its frame.
          s.deferred = false
          s.cues = cues
        }
        if (mode !== s.prefs.mode) order.reset(s.current)
        if (
          ['lock', 'deskTop', 'deskMode', 'deskSize', 'deskTitle', 'deskAlign'].some(
            (key) => key in c.patch
          )
        )
          desktopDock?.sync()
        windows.get('mini')?.setAlwaysOnTop(!backgroundTest && s.prefs.miniTop)
        break
      }
      case 'undo':
        if (previous) {
          s.queue = previous
          previous = undefined
        }
        break
      case 'reverse':
        checkpoint()
        s.queue.reverse()
        break
      case 'clear':
        checkpoint()
        s.queue = []
        break
      case 'dedupe': {
        checkpoint()
        const seen = new Map<string, string>()
        for (const e of s.queue) if (!seen.has(e.id) || e.key === s.current) seen.set(e.id, e.key)
        s.queue = s.queue.filter((e) => seen.get(e.id) === e.key)
        break
      }
      case 'clearHistory':
        s.history = []
        break
      case 'clearSection':
        if (sections.includes(c.id)) s.catalogSearches[c.id] = []
        break
      case 'rememberSource':
        if (
          ['music', 'discover', ...sections].includes(c.id) &&
          c.name &&
          (c.name === 'ALL' || Object.hasOwn(channels, c.name))
        )
          s.sourceMemory[c.id] = c.name
        break
      case 'starStyle':
        if (catalog.styles.some((t) => t.id === c.id))
          s.styleStars = s.styleStars.includes(c.id)
            ? s.styleStars.filter((v) => v !== c.id)
            : [c.id, ...s.styleStars]
        break
      case 'clearSearch':
        s.searches = []
        break
      case 'files':
      case 'folder': {
        const r = await dialog.showOpenDialog(main, {
          properties: [c.type === 'files' ? 'openFile' : 'openDirectory', 'multiSelections'],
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
        return importFiles(r.filePaths, c.list)
      }
      case 'legacyFolder':
      case 'legacy': {
        const result = await lib.import(c.type === 'legacyFolder')
        if (typeof result === 'string') return result
        restoreCovers()
        material()
        if (result.packed) {
          interrupted = undefined
          if (s.desktop) show('desktop')
          else windows.get('desktop')?.hide()
          desktopDock?.sync()
          trayActions()
          for (const [role, w] of windows)
            if (role === 'mini') {
              w.setAlwaysOnTop(!backgroundTest && s.prefs.miniTop)
              miniDock?.reset(fit('mini'))
            } else if (role === 'desktop') desktopDock?.restore()
          previous = undefined
          order.reset('')
          select(s.current, false, s.time)
        }
        refresh()
        return result.message
      }
      case 'backup':
        await lib.export()
        return ''
      case 'cacheUsage':
        return JSON.stringify(await cacheUsage(cache))
      case 'clearCache': {
        clearTagCache()
        summaryTask?.control.abort()
        summaryCache.clear()
        browseCache.clear()
        const freed = trimCache(cache, 0, active(s)?.id)
        return (s.prefs.language === 'en' ? 'Cleared ' : '已清理 ') + (freed / 1048576).toFixed(1) + ' MiB'
      }
      case 'aboutLink': {
        const project = 'https://github.com/AffectionParadise/LightMusic-Next'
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
      case 'lxSelect':
      case 'lxDelete':
      case 'lxImportUrl':
      case 'lxImport':
      case 'lxRemove':
      case 'lxToggle': {
        const before = s.lxSources?.find((x) => x.enabled)?.id
        const message = await configureLx(c, main, profile, s)
        const after = s.lxSources?.find((x) => x.enabled)?.id
        if (!message && before !== after) {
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
          filters: [{ name: 'Lyrics', extensions: lyricExtensions }]
        })
        if (!pick.filePaths[0] || session !== s.session) return ''
        const data = await readLyrics(pick.filePaths[0]).catch(() => null)
        if (session !== s.session) return ''
        if (!data) return s.prefs.language === 'en' ? 'Cannot read this lyrics file' : '无法读取此歌词文件'
        manualLyricSession = session
        displayLyrics(s, refresh, data)
        refresh()
        return ''
      }
      case 'updates':
        await checkUpdate(main, root, profile, s.prefs.language === 'en', (message) => {
          s.updateMessage = message
          refresh()
        })
        return ''
      case 'picture': {
        if (c.name) {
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
        const list = s.lists.find((l) => l.id === (c.list || 'local'))
        if (!list) return en ? 'Playlist unavailable' : '歌单不可用'
        const items = [...new Set(list.ids)].map((id) => lib.data[id]).filter((t) => t?.path)
        if (!items.length) return en ? 'No local files to check' : '歌单中没有可检查的本地文件'
        const bad = await audit(items)
        for (const t of items) if (lib.data[t.id] === t) s.tracks[t.id] = publicInfo(t)
        refresh()
        if (!bad.length) return en ? 'All files are accessible' : '所有本地文件均可访问'
        await dialog.showMessageBox(main, {
          type: 'warning',
          message: en ? bad.length + ' files are unavailable' : bad.length + ' 个文件无法访问，曲库已保留',
          detail: bad.slice(0, 30).join('\n') + (bad.length > 30 ? '\n…' : ''),
          buttons: [en ? 'OK' : '知道了']
        })
        return ''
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
      case 'create':
        if (c.name?.trim())
          s.lists.push({
            id: crypto.randomUUID(),
            title: c.name.trim().slice(0, 100),
            ids: [],
            kind: 'local'
          })
        break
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
        if (s.prefs.cachePolicy !== 'manual') trimCache(cache, s.prefs.cacheLimit, c.id)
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
        downloads.add(c.id, 'lyrics')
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
      case 'download':
        downloads.add(c.id)
        break
      case 'retry':
        downloads.retry(c.id)
        break
      case 'cancel':
        downloads.stop(c.id)
        break
      case 'favorite': {
        const item = entities.get(c.key)
        if (item) {
          const index = s.favorites.findIndex((x) => entityKey(x) === entityKey(item))
          if (index >= 0) s.favorites.splice(index, 1)
          else s.favorites.unshift(item)
        }
        break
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
        const values = Object.fromEntries(
          Object.keys(sound).map((k) => [k, Reflect.get(s.prefs, k)])
        ) as typeof sound
        s.presets = [{ name, values }, ...s.presets.filter((x) => x.name !== name)].slice(0, 60)
        break
      }
      case 'dropEffect':
        s.presets = s.presets.filter((t) => t.name !== c.id)
        break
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
      case 'starTheme': {
        if ([...catalog.themes, ...s.themes].some((x) => x.id === c.id))
          s.themeStars = s.themeStars.includes(c.id)
            ? s.themeStars.filter((i) => i !== c.id)
            : [c.id, ...s.themeStars]
        break
      }
      case 'archiveTheme': {
        if (s.themes.some((x) => x.id === c.id)) {
          s.themeArchive = s.themeArchive.includes(c.id)
            ? s.themeArchive.filter((i) => i !== c.id)
            : [c.id, ...s.themeArchive]
          if (s.prefs.theme === c.id) applyTheme('default')
        }
        break
      }
      case 'subtitle': {
        const item = active(s),
          token = s.session
        if (!item?.video || item.id !== c.id) return ''
        const { filePaths } = await dialog.showOpenDialog(main, {
          properties: ['openFile'],
          filters: [{ name: '字幕', extensions: ['srt', 'vtt'] }]
        })
        const file = filePaths[0]
        if (!file) return ''
        if ((await fs.promises.stat(file)).size > 4194304) return '字幕不能超过 4 MiB'
        const cues = subtitles(await fs.promises.readFile(file, 'utf8'))
        if (token === s.session) s.cues = cues
        break
      }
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
      case 'miniAction': {
        if (!s.mini) return '不可用'
        if (c.action === 'quit') return command({ type: 'quit' })
        const t = active(s)
        if (!miniActions(t)[c.action]) return '不可用'
        if (c.action === 'download') return command({ type: 'download', id: t.id })
        bring()
        windows.get('main')?.webContents.send('track-tool', c.action)
        return ''
      }
      case 'mini':
      case 'desktop':
        toggleWindow(c.type)
        return ''
      case 'unlock':
        s.prefs.lock = false
        desktopDock?.sync()
        break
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
      case 'min':
        main.minimize()
        return ''
      case 'max':
        if (main.isMaximized()) main.unmaximize()
        else main.maximize()
        return ''
      default:
        return '操作不可用'
    }
  if (s.current && !s.queue.some((e) => e.key === s.current)) select('')
  refresh()
  return ''
}
function trusted(event: IpcMainEvent | IpcMainInvokeEvent, main = false) {
  const frame = event.senderFrame
  if (frame !== event.sender.mainFrame || !frame || frame.url.split('#')[0] !== base.split('#')[0])
    return false
  return [...windows].some(([role, w]) => w.webContents === event.sender && (!main || role === 'main'))
}
function connect() {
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
    if (trusted(e, true) && sourceMenu?.token === token) cancelSourceMenu()
  })
  ipcMain.handle('endpoints', (e) => (trusted(e, true) ? endpoints() : []))
  ipcMain.handle('initial', (e) => (trusted(e) ? s : undefined))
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
        ...(windows.get('mini')?.webContents === e.sender ? ['select', 'miniMenu', 'miniAction'] : [])
      ].includes(c.type)
    )
      return '不可用'
    const parsed = commandSchema.safeParse(c)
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
      z.enum(['ALL', ...Object.keys(channels)]).parse(source),
      force === true
    )
  })
  // Collection information and its track list have independent requests, retries and lifetimes.
  for (const detailKind of ['playlist', 'artist', 'radio', 'user'] as const) {
    ipcMain.on('cancel-' + detailKind + '-info', (e, source, id) => {
      if (!trusted(e, true) || typeof source !== 'string' || typeof id !== 'string') return
      if (summaryTask?.key === entityKey({ kind: detailKind, source, id })) summaryTask.control.abort()
    })
    ipcMain.handle(detailKind + '-info', async (e, source, id, force = false) => {
      if (
        !trusted(e, true) ||
        typeof source !== 'string' ||
        typeof id !== 'string' ||
        !(detailKind === 'user'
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
      const previous = entities.get(key) || s.favorites.find((item) => entityKey(item) === key)
      const hit = summaryCache.get(key)
      if (!force && hit && Date.now() - hit.time < 120000) {
        cover(hit.value.item)
        return hit.value
      }
      const control = new AbortController()
      summaryTask = { control, key }
      const signal = AbortSignal.any([control.signal, AbortSignal.timeout(9000)])
      try {
        const value =
          detailKind === 'user'
            ? await userInfo(source, id, signal, previous)
            : detailKind === 'artist'
              ? await artistInfo(source, id, signal)
              : detailKind === 'radio'
                ? await radioInfo(source, id, signal)
                : await playlistInfo(source, id, signal)
        signal.throwIfAborted()
        if (previous) {
          value.item.by ||= previous.by
          value.item.image ||= previous.image
        }
        cover(value.item)
        summaryCache.delete(key)
        if (summaryCache.size >= 96) summaryCache.delete(summaryCache.keys().next().value!)
        summaryCache.set(key, { time: Date.now(), value })
        return value
      } catch {
        if (control.signal.aborted || !previous) return
        cover(previous)
        return { item: previous, tags: [], partial: true }
      } finally {
        if (summaryTask?.control === control) summaryTask = undefined
      }
    })
  }
  ipcMain.handle('discover', async (e, kind, term, page, rawSource = 'NC', retry = false, options = {}) => {
    const source = z.enum(['ALL', ...Object.keys(channels)]).parse(rawSource)
    if (!trusted(e, true)) throw Error('窗口不可用')
    if (['suggest', 'trends', 'comments'].includes(kind)) {
      const data = await browse(
        z.enum(kinds).parse(kind),
        z.string().max(200).parse(term),
        z.number().int().min(1).max(500).parse(page),
        AbortSignal.timeout(6500),
        source
      )
      return data.threads ? { ...data, threads: prepareAvatars(data.threads) } : data
    }
    const tool = kind === 'mv' && options?.tool === true
    const category =
      kind === 'programSearch' && (source === 'ME' || source === 'ALL')
        ? z
            .string()
            .max(100)
            .parse(options?.category ?? '')
        : ''
    const task = new AbortController()
    if (tool) {
      videoQuery?.abort()
      videoQuery = task
    } else {
      catalogueQuery?.abort()
      catalogueQuery = task
    }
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
      category
    )
    if (task.signal.aborted) throw Error('查询已取消')
    if (!tool && retry !== true && sections.includes(kind) && term.trim() && page === 1) {
      s.catalogSearches[kind] = [term, ...(s.catalogSearches[kind] || []).filter((v) => v !== term)].slice(
        0,
        s.prefs.searchLimit
      )
      if (s.prefs.rememberSources) s.sourceMemory[kind] = source
    }
    data.items.forEach(cover)
    if (data.album) cover(data.album.item)
    putSongs(data.songs)
    refresh()
    return {
      items: data.items,
      album: data.album,
      songs: data.songs.map((song) => {
        const hit = data.lyricHits?.[song.id]
        return hit ? { ...publicInfo(song), lyricHit: hit } : publicInfo(song)
      }),
      photos: galleryPages(data.photos),
      categories: data.categories,
      notes: data.notes,
      failed: data.failed,
      more: data.more,
      total: data.total
    }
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
      z.enum(['ALL', ...Object.keys(channels)]).parse(source),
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
        if (s.prefs.rememberSources) s.sourceMemory.music = source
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
      token !== s.session ||
      !s.playing ||
      s.prefs.output === 'browser' ||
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
      s.prefs.nativeDevice,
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
    if (s.deferred) return
    s.time = c.time
    s.duration = c.duration || s.duration
    broadcast('clock', c, true)
  })
  ipcMain.on('report', (e, key, event, msg) => {
    if (!trusted(e, true) || key !== s.session) return
    if (event === 'ended') move(1, true)
    else if (event === 'failed') {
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
        s.playing = false
        fail('视频当前无法播放，请检查格式或可用画质')
        return
      }
      if (restoreAfterUpgrade()) return
      upgradeTask?.abort()
      if (s.prefs.autoSwitch && active(s)?.source && !active(s)?.video && s.playing) void switchSource()
      else {
        playbackFailure(currentMediaError() || String(msg).slice(0, 140))
      }
    } else if (event === 'started') {
      startedSession = s.session
      checkPlaybackQuality()
      failures.reset()
      const t = active(s)
      if (!t) return
      s.history = [t.id, ...s.history.filter((id) => t.id !== id)].slice(0, s.prefs.historyLimit)
      s.error = ''
      refresh()
    }
  })
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (windows.size) bring()
  })
  app.on('before-quit', () => {
    sink.stop()
    exiting = true
    switching?.finish(s.mini)
    trayMenu?.dispose()
    cancelSkip()
    abortProbe()
    query?.abort()
    catalogueQuery?.abort()
    videoQuery?.abort()
    if (lib) {
      if (s.prefs.cachePolicy === 'exit') trimCache(cache, 0)
      downloads.batch('cancel')
      try {
        lib.save()
      } catch {
        console.error('无法保存曲库，请检查磁盘空间与写入权限')
      }
    }
  })
  app
    .whenReady()
    .then(async () => {
      lib = new Library(profile)
      s = lib.s
      s.nativeOutput = process.platform === 'win32'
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
      const legacyFiles = Object.values(lib.data).filter((t) => t.path && !t.filename)
      if (legacyFiles.length)
        void audit(legacyFiles).then(() => {
          for (const t of legacyFiles) if (lib.data[t.id] === t) s.tracks[t.id] = publicInfo(t)
          refresh()
        })
      startPreferences(s.prefs)
      if (s.prefs.startup !== 'restore') s.mini = s.prefs.startup === 'mini'
      lib.setDownloadFolders(lib.folder || join(app.getPath('downloads'), 'LightMusic'), lib.videoFolder)
      proxy(s.prefs.proxy)
      if (s.prefs.cachePolicy !== 'manual') trimCache(cache, s.prefs.cacheLimit)
      downloads = new Downloads(lib, refresh)
      restoreCovers()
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
        (id) => art.get(id) || avatars.get(id) || galleryArt.get(id) || sheetImage(id),
        (id) => {
          if (id && warming?.id === id) return playbackPrefs(warming.level)
          return id && (id === s.handoff || id === active(s)?.id) ? playbackPrefs(manualQuality) : s.prefs
        },
        (id, track, label, via, lx, session) => {
          if (warming?.id === id && warming.track === track) {
            if (!warming.label || streamTier(label)) Object.assign(warming, { label, via, lx })
            if (warming.upgrade && belowPreference(label, preferredAudio(s.prefs))) warming.done(false)
            return
          }
          if (id === s.handoff) id = active(s)?.id || ''
          if (
            (session != null && session !== String(s.session)) ||
            (!label && !via && !lx && !s.lxPlayback) ||
            active(s)?.id !== id ||
            (replacement || lib.data[id]) !== track ||
            (s.actualQuality === label &&
              s.embeddedSource === via &&
              s.lxPlayback?.used === lx?.used &&
              s.lxPlayback?.name === lx?.name &&
              s.lxPlayback?.httpStatus === lx?.httpStatus)
          )
            return
          s.lxPlayback = lx
          s.embeddedSource = via
          s.actualQuality = label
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
            lib.later()
          }
          broadcast('state', s)
        },
        (id, track) => {
          if (id === s.handoff) id = active(s)?.id || ''
          const session = s.session
          const probe = track.source === 'LZ' && pendingProbe?.trackId === id ? pendingProbe : undefined
          return (e, timeout) => {
            if (e && probe && pendingProbe === probe)
              videoProbeIssue = mediaIssue(e, s.prefs.language === 'en', timeout)
            if (s.session !== session || active(s)?.id !== id || (replacement || lib.data[id]) !== track)
              return
            lastMediaError = e
              ? { session, reason: mediaIssue(e, s.prefs.language === 'en', timeout) }
              : undefined
          }
        }
      )
      connect()
      screen.on('display-removed', rescueWindows)
      screen.on('display-metrics-changed', rescueWindows)
      if (s.current) select(s.current, s.prefs.autoResume && !active(s)?.video, s.time)
      s.dark = nativeTheme.shouldUseDarkColors
      nativeTheme.on('updated', () => {
        s.dark = nativeTheme.shouldUseDarkColors
        refresh()
      })
      show('main')
      material()
      try {
        tray = new Tray(
          process.platform === 'darwin'
            ? nativeImage
                .createFromBuffer(iconFile.subarray(iconFile.readUInt32LE(18)))
                .resize({ width: 18 })
            : icon
        )
        if (process.platform !== 'win32') tray.on('click', bring)
        tray.on('double-click', bring)
        trayActions()
      } catch {
        tray = undefined
      }
      if (s.desktop) show('desktop')
      if (s.mini) show('mini')
      if (app.isPackaged && !process.env.LIGHTMUSIC_PROFILE && s.prefs.autoCheckUpdates) {
        setTimeout(() => {
          const main = windows.get('main')
          if (exiting || !main || main.isDestroyed() || !s.prefs.autoCheckUpdates) return
          void checkUpdate(
            main,
            root,
            profile,
            s.prefs.language === 'en',
            (message) => {
              s.updateMessage = message
              if (!exiting) refresh()
            },
            { download: s.prefs.autoDownloadUpdates }
          )
        }, 12000).unref()
      }
    })
    .catch((e) => {
      console.error(e)
      app.exit(1)
    })
}
