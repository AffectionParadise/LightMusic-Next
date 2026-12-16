import { preferredAudio } from '../shared/quality'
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
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import fs from 'node:fs'
import { z } from 'zod'
import { acknowledge, checkUpdate } from './updater'
import { commandSchema } from './commands'
import { subtitles } from '../core/subtitles'
import { empty, active, type Command, type Clock, type State } from '../shared/model'
import type { Local } from '../shared/model'
import { fitWindow } from '../core/layout'
import { Failures } from '../core/failures'
import { readTags, editTags, displayLyrics, lyricText } from './work'
import { endpoints } from '../services/endpoints'
import { Output } from '../services/wasapi'
import { releaseStreams } from '../services/hls'
import { proxy, trimCache } from './system'
import { desktopWindow } from './desktop'
import { deskHeight, deskTools, restoreDesk } from '../core/desktop'
import { dock } from './miniDock'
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
import { scan, setupProtocol, convert } from './media'
import { alternatives, lyrics, search, stream, serviceError, mediaIssue } from '../services/online'
import { discover, kinds, artwork } from '../services/discover'
import type { CommentEntry } from '../shared/comments'
import { createHash } from 'node:crypto'
import { entityKey, type Entity } from '../shared/model'
import { channels } from '../shared/sources'
import { entityPage } from '../services/otherCatalogue'
import { pageFor } from '../services/providers'
const browseCache = new Map<string, { time: number; value: Awaited<ReturnType<typeof discover>> }>()
async function browse(
  kind: Parameters<typeof discover>[0],
  term: string,
  page: number,
  signal: AbortSignal,
  source = 'NC',
  force = false
) {
  signal.throwIfAborted()
  const key = JSON.stringify([source, kind, term, page])
  if (force) browseCache.delete(key)
  const hit = browseCache.get(key)
  if (hit && Date.now() - hit.time < 120000) return hit.value
  const value = await discover(kind, term, page, signal, source).catch((e) => {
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
import { sound } from '../shared/effects'
import { Downloads } from './downloads'
import { loadThemeFolders, loadTheme, saveTheme } from './themes'
import catalog from '../shared/catalog.json'

const root = app.isPackaged ? join(process.resourcesPath, 'assets') : join(app.getAppPath(), 'resources')
const icon = join(root, 'logo.ico'),
  dir = dirname(fileURLToPath(import.meta.url))
const portable = join(dirname(process.execPath), 'LightMusic Data')
let profile = join(app.getPath('appData'), 'LightMusic-Electron')
if (app.isPackaged && fs.existsSync(join(dirname(process.execPath), 'portable.flag'))) {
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
let previous: State['queue'] | undefined, query: AbortController | undefined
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
async function restoreM4aCovers() {
  const candidates = Object.values(lib.data).filter(
    (t): t is Local & { path: string } =>
      !t.remote && !t.missing && !!t.path && /\.m4a$/i.test(t.path) && (!t.coverChecked || !!t.cover)
  )
  if (!candidates.length) return
  const cached = new Set(await fs.promises.readdir(cache))
  const pending = candidates.filter(
    (t) =>
      !t.cover ||
      (t.cover.startsWith('light://cover/') && !cached.has(t.cover.slice('light://cover/'.length)))
  )
  const pathKey = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path)
  for (let start = 0; start < pending.length && !exiting; start += 64) {
    const batch = pending.slice(start, start + 64).filter((t) => lib.data[t.id] === t)
    if (!batch.length) continue
    // Invalidate stale image URLs before restoring them under the same content hash.
    if (batch.some((t) => t.cover)) {
      for (const t of batch) {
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
      if (!found?.coverChecked || lib.data[t.id] !== t || t.cover) continue
      t.coverChecked = true
      if (!found.cover) continue
      t.cover = found.cover
      if (s.tracks[t.id]) s.tracks[t.id].cover = t.cover
      changed = true
    }
    if (changed) refresh()
    else if (tracks.length) lib.later()
  }
}
function restoreCovers() {
  void restoreM4aCovers().catch((e) => console.warn('M4A cover scan failed', e))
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
    else if (!desk.isVisible()) desk.showInactive()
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
      if (!(s.prefs.hideDeskVideo && active(s)?.video)) old.showInactive()
      return old
    }
    old.show()
    old.focus()
    return old
  }
  const desk = role === 'desktop',
    main = role === 'main',
    bounds = screen.getPrimaryDisplay().workArea
  const reading = desk ? restoreDesk(bounds, deskHeight(s.prefs)) : undefined
  const width = reading?.width ?? Math.min(bounds.width, main ? 1190 : s.prefs.miniWidth),
    height = reading ? reading.height + deskTools : main ? Math.min(770, bounds.height) : 88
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
      if (desk) w.showInactive()
      else w.show()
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
async function closeMain() {
  if (s.prefs.close === 'exit' || !tray) {
    app.quit()
    return
  }
  if (s.prefs.close === 'hide') {
    windows.get('main')?.hide()
    return
  }
  const r = await dialog.showMessageBox({
    type: 'question',
    message: s.prefs.language === 'en' ? 'Close LightMusic' : '关闭轻音',
    buttons:
      s.prefs.language === 'en' ? ['Hide to tray', 'Quit', 'Cancel'] : ['隐藏到托盘', '退出应用', '取消'],
    cancelId: 2
  })
  if (!r.response) windows.get('main')?.hide()
  if (r.response === 1) app.quit()
}
let lastMediaError: { session: number; reason: string } | undefined
const currentMediaError = () => (lastMediaError?.session === s.session ? lastMediaError.reason : '')
let replacement: Local | undefined, lookup: AbortController | undefined
async function switchSource(automatic = false) {
  const t = active(s),
    session = s.session
  if (!t?.source || t.video) return ''
  if (replacement && !automatic) {
    select(s.current, true, s.time)
    refresh()
    return ''
  }
  lookup?.abort()
  const task = (lookup = new AbortController())
  try {
    const signal = AbortSignal.any([task.signal, AbortSignal.timeout(11000)])
    const candidates = await alternatives(t, signal, !automatic)
    if (task.signal.aborted || session !== s.session) return ''
    const en = s.prefs.language === 'en'
    if (!automatic && candidates.length) {
      const r = await dialog.showMessageBox(windows.get('main')!, {
        message: en ? 'Select a recording' : '选择匹配的录音版本',
        detail: candidates
          .map(
            (x, i) =>
              i +
              1 +
              ' · ' +
              [x.source, x.title, x.artist, x.album, Math.round(x.duration) + ' s']
                .filter(Boolean)
                .join(' · ')
          )
          .join('\n'),
        buttons: [en ? 'Cancel' : '取消', ...candidates.map((x, i) => i + 1 + ' · ' + x.source)],
        cancelId: 0,
        defaultId: 0
      })
      if (!r.response || task.signal.aborted || session !== s.session) return ''
      const chosen = candidates[r.response - 1]
      candidates.splice(0, candidates.length, chosen)
    }
    for (const candidate of candidates) {
      try {
        const r = await stream(
          candidate,
          'bytes=0-1023',
          AbortSignal.any([automatic ? signal : task.signal, AbortSignal.timeout(3500)]),
          preferredAudio(s.prefs)
        )
        await r.body?.cancel()
      } catch {
        continue
      }
      if (task.signal.aborted || session !== s.session || (automatic && !s.playing)) return ''
      replacement = candidate
      s.actualSource = candidate.source
      s.embeddedSource = undefined
      s.actualQuality = undefined
      s.session++
      s.error = ''
      s.playing = true
      const key = s.session
      s.deferred = false
      refresh()
      if (!s.lines.length)
        void lyrics(candidate)
          .then((l) => {
            if (l?.lyric && key === s.session) {
              displayLyrics(s, refresh, l)
              refresh()
            }
          })
          .catch(() => {})
      return (en ? 'Switched to ' : '已切换至 ') + candidate.source
    }
  } catch {
    if (task.signal.aborted || session !== s.session) return ''
  }
  if (task.signal.aborted || session !== s.session) return ''
  if (automatic && s.playing)
    playbackFailure(
      currentMediaError() ||
        (s.prefs.language === 'en' ? 'No matching playable recording' : '当前来源不可播放，未找到匹配版本')
    )
  return s.prefs.language === 'en' ? 'No matching playable recording' : '未找到可播放的匹配版本'
}
let probeId = 0
let pendingProbe: { id: number; done: (value: boolean | undefined) => void } | undefined
let failureTimer: ReturnType<typeof setTimeout> | undefined
function cancelSkip() {
  clearTimeout(failureTimer)
  failureTimer = undefined
}
function abortProbe() {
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
    pendingProbe = { id: token, done }
    windows.get('main')!.webContents.send('probe', { id: token, track })
  })
}
const unavailableVideo = () =>
  s.prefs.language === 'en' ? 'Video is unavailable. Playback unchanged.' : '视频不可用，原播放状态已保留'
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
  replacement = undefined
  s.actualSource = undefined
  s.embeddedSource = undefined
  s.actualQuality = undefined
  const t = lib.data[s.queue.find((e) => e.key === key)?.id ?? '']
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
    if (session !== s.session || session === manualLyricSession) return
    displayLyrics(s, refresh, {
      lyric: raw?.lyric || l?.lyric || t.lyric,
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
  } else if (s.error || s.deferred) select(s.current, true, s.time)
  else s.playing = !s.playing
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
        return switchSource()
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
          s.time = Math.min(s.duration, Math.max(0, c.time))
          main.webContents.send('seek', { time: s.time, session: s.session })
        }
        break
      case 'settings': {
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
        update(s.prefs, c.patch)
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
          browseCache.clear()
        }
        if ('script' in c.patch || 'romaji' in c.patch || 'traditionalLyric' in c.patch)
          displayLyrics(s, refresh)
        if (c.patch.theme) applyTheme(s.prefs.theme)
        if ('concurrency' in c.patch) downloads.pump()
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
        windows.get('mini')?.setAlwaysOnTop(s.prefs.miniTop)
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
              w.setAlwaysOnTop(s.prefs.miniTop)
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
      case 'clearCache': {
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
      case 'lxImport':
      case 'lxRemove':
      case 'lxToggle': {
        const message = await configureLx(c.type, main, profile, s)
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
        trimCache(cache, s.prefs.cacheLimit, c.id)
        return ''
      case 'sourcePage': {
        const item = lib.data[c.id]
        const entry = entities.get(c.id)
        const url = item ? pageFor(item) : entry && entityPage(entry)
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
        if (!path || /\.(lrc|lml)$/i.test(path)) return unavailable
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
      case 'close':
        await closeMain()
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
  ipcMain.handle('discover', async (e, kind, term, page, rawSource = 'NC', retry = false) => {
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
    query?.abort()
    const task = (query = new AbortController())
    const data = await browse(
      z.enum(kinds).parse(kind),
      z.string().max(200).parse(term),
      z.number().int().min(1).max(500).parse(page),
      AbortSignal.any([task.signal, AbortSignal.timeout(15000)]),
      source,
      retry === true
    )
    if (task.signal.aborted) throw Error('查询已取消')
    if (retry !== true && sections.includes(kind) && term.trim() && page === 1) {
      s.catalogSearches[kind] = [term, ...(s.catalogSearches[kind] || []).filter((v) => v !== term)].slice(
        0,
        s.prefs.searchLimit
      )
      if (s.prefs.rememberSources) s.sourceMemory[kind] = source
    }
    data.items.forEach(cover)
    putSongs(data.songs)
    refresh()
    return {
      items: data.items,
      songs: data.songs.map(publicInfo),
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
      s.partial = s.partial.filter((key) => key !== source)
    } else {
      if (s.prefs.rememberSources) s.sourceMemory.music = source
      s.partial = partial
      s.searches = [term, ...s.searches.filter((x) => x !== term)].slice(0, s.prefs.searchLimit)
    }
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
      if (s.prefs.autoSwitch && active(s)?.source && !active(s)?.video && !replacement && s.playing)
        void switchSource(true)
      else {
        playbackFailure(currentMediaError() || String(msg).slice(0, 140))
      }
    } else if (event === 'started') {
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
    if (lib) {
      if (s.prefs.clearOnExit) trimCache(cache, 0)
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
      trimCache(cache, s.prefs.cacheLimit)
      downloads = new Downloads(lib, refresh)
      restoreCovers()
      setupProtocol(
        root,
        cache,
        (id) => (replacement && active(s)?.id === id ? replacement : lib.data[id]),
        (id) => art.get(id) || avatars.get(id) || galleryArt.get(id) || sheetImage(id),
        () => s.prefs,
        (id, track, label, via) => {
          if (
            (!label && !via) ||
            active(s)?.id !== id ||
            (replacement || lib.data[id]) !== track ||
            (s.actualQuality === label && s.embeddedSource === via)
          )
            return
          s.embeddedSource = via
          s.actualQuality = label
          broadcast('state', s)
        },
        (id, track) => {
          const session = s.session
          return (e, timeout) => {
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
        tray = new Tray(icon)
        tray.on('double-click', bring)
        trayActions()
      } catch {
        tray = undefined
      }
      if (s.desktop) show('desktop')
      if (s.mini) show('mini')
    })
    .catch((e) => {
      console.error(e)
      app.exit(1)
    })
}
