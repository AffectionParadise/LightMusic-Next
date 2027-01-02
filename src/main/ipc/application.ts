import type { PlayerWindows } from '../windows/playerWindows'
import { answerDecision, connectDecisions } from '../decision'
import type { Role } from '../windows/playerWindows'
import type { PlaybackSession } from '../playback/session'
import type { CommandRouter } from '../actions/router'
import { withAccountReads } from '../../services/integrations/accountReads'
import { isBiliDetailTerm } from '../../shared/bili'
import type { Connections } from '../integrations/connections'
import type { MainWindowFor } from './mainWindow'
import { startDebugStage } from '../playback/debugStage'
import { connectStage } from './stage'
import { connectEffects } from './effects'
import { connectDiagnostics } from './diagnostics'
import { connectHistory } from './history'
import { connectSearch } from './search'
import { neteaseDetails } from '../../services/catalogue/neteaseDetails'
import type { LocalLibrary } from '../library/localLibrary'
import { matchSelection } from '../library/metadataFill'
import { app, BrowserWindow, dialog, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import fs from 'node:fs'
import { z } from 'zod'
import type { DeveloperRecorder } from '../diagnostics/recordings'
import { commandSchema, guideImportSchema, queueEditSchema } from '../commands'
import type { ImportOutcome } from '../../core/quickStart'
import { readStrokes } from '../playback/strokeFiles'
import { active, type Command } from '../../shared/model'
import { quickPlaybackRates } from '../../shared/playbackTools'
import type { Local } from '../../shared/model'
import { readTags, displayLyrics } from '../work'
import { present } from '../windows/testWindow'
import { sheets } from '../../services/catalogue/sheets'
import { entries } from '../../core/queue'
import { type Library, publicInfo } from '../library/library'
import { lyrics } from '../../services/online'
import { entityKey } from '../../shared/model'
import { installedSources, sourceManifest } from '../../shared/sources'
import { SourceAccounts } from '../integrations/sourceAccounts'
import { SourceSessions } from '../integrations/sourceSessions'
import { platformWindow } from '../integrations/platformWindow'
import { sourceAdapter } from '../../services/sources/registry'
import type { MixInstaller } from '../playback/mixInstaller'
import type { createCatalogueQueries } from '../library/catalogueQueries'
import type { createCatalogueView } from '../library/catalogueView'
import { connectCatalogue } from './catalogue'
import { type createFileImports, pickMusic } from '../library/fileImports'
import type { Favorites } from '../library/favorites'

export function connectApplication({
  lib,
  favorites,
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
}: {
  lib: Library
  favorites: Pick<Favorites, 'setTracks'>
  refresh: () => void
  isExiting: () => boolean
  command: (c: Command, fromDownload?: boolean) => Promise<string>
  trusted: (event: IpcMainEvent | IpcMainInvokeEvent, main?: boolean) => boolean
  windows: ReadonlyMap<Role, BrowserWindow>
  profile: string
  root: string
  cache: string
  playback: PlaybackSession
  recorder: DeveloperRecorder
  mixInstaller: MixInstaller
  queries: ReturnType<typeof createCatalogueQueries>
  catalogueView: ReturnType<typeof createCatalogueView>
  localLibrary: LocalLibrary
  fileImports: ReturnType<typeof createFileImports>
  putSongs: (tracks: Local[]) => void
  connections: Connections
  player: PlayerWindows
  windowFor: MainWindowFor
  router: CommandRouter
  sendState: (w: BrowserWindow) => void
  syncSender: (w: BrowserWindow) => void
  debugSnapshot: boolean
  trackArtwork: (t: Local) => string | false | undefined
}) {
  const s = lib.s
  const { cover, catalogueCard } = catalogueView
  ipcMain.on('shortcut-capture', (e, value: unknown) => {
    if (process.platform === 'win32' && windowFor(e) && typeof value === 'boolean')
      player.captureShortcut(e.sender, value)
  })
  ipcMain.on('decision-ready', (e) => {
    if (!windowFor(e)) return
    const target = e.sender
    connectDecisions((request) => {
      if (isExiting() || target.isDestroyed() || target !== windows.get('main')?.webContents) return
      if (request.decision) player.bring()
      target.send('decision', request)
    })
  })
  ipcMain.on('decision-answer', (e, token, answer) => {
    if (windowFor(e)) answerDecision(token, answer)
  })
  ipcMain.on('desk-action', (e, event) => {
    if (trusted(e) && windows.get('desktop')?.webContents === e.sender) player.desktopAction(event)
  })
  const stopStage = connectStage(
    windowFor,
    lib,
    { profile, root, cache, modelDir: () => mixInstaller.dir },
    refresh
  )
  connectEffects(windowFor, lib, profile, refresh)
  const sourceAccounts = new SourceAccounts({
    entity: cover,
    register(songs) {
      putSongs(songs)
      // 曲目工具发出自身命令前，先在主渲染进程解析标识。
      const main = windows.get('main')
      if (main) sendState(main)
    },
    isFavorite: (key) => s.favorites.some((item) => entityKey(item) === key),
    describe: publicInfo,
    enrich: (source, songs, signal) =>
      withAccountReads(source, async () => sourceAdapter(source)?.enrich?.(songs, signal, true)),
    async dispatch(songs, action) {
      putSongs(songs)
      const ids = songs.map((t) => t.id)
      if (action === 'favoriteVideo') return command({ type: 'like', ids })
      if (action === 'download') return command({ type: 'queueDownloads', ids, preview: ids.length > 1 })
      return command({ type: action, ids })
    },
    artwork: (song) => {
      const src = trackArtwork(song)
      return src ? catalogueView.galleryPages([{ src, title: '' }])?.[0]?.src : undefined
    },
    installed: (source) => !!sourceManifest(source),
    provider: (source) => sourceAdapter(source)?.account,
    vault: new SourceSessions(profile),
    open: (source, cancel, mode) => platformWindow(source, windows.get('main')!, cancel, mode),
    local: (source) =>
      (s.lists.find((l) => l.id === 'liked')?.ids ?? [])
        .map((id) => lib.data[id])
        .filter((t) => t?.source === source),
    async accept(songs, destination) {
      if (isExiting()) throw Error('changed')
      putSongs(songs)
      const ids = songs.map((t) => t.id)
      if (destination.kind === 'favorites') {
        // 插入位置仅来自本次确认的主进程快照，不能由普通收藏命令或渲染端提供。
        await favorites.setTracks(ids, true, destination.placement)
        return
      }
      const { index } = destination
      const before = s.session
      await command({ type: 'play', ids, index })
      if (
        s.session === before ||
        s.queue[index]?.key !== s.current ||
        s.queue.length !== ids.length ||
        !s.queue.every((e, i) => e.id === ids[i])
      )
        return
      // 匹配的来源页面属于当前队列，不计作手动请求。每次编辑或替换均生成新的不可变队列。
      let expected = s.queue
      return (more) => {
        if (s.queue !== expected || isExiting()) return false
        putSongs(more)
        s.queue = expected = expected.concat(entries(more.map((t) => t.id)))
        refresh()
        return true
      }
    }
  })
  app.once('before-quit', () => sourceAccounts.dispose())
  ipcMain.handle('source-account', (event, action: unknown) => {
    // 首屏查询可能晚于 before-quit 抵达。服务已释放，不能再访问账号或发起外部请求。
    if (isExiting()) return { accounts: [], error: 'unavailable' }
    if (!trusted(event, true)) throw Error('Invalid sender')
    return sourceAccounts.handle(action)
  })
  ipcMain.on('obs-sample', (event, session: unknown, color: unknown) => {
    if (
      trusted(event, true) &&
      s.obsCoverRequested &&
      session === s.session &&
      typeof color === 'string' &&
      color.length === 7 &&
      /^#[0-9a-f]{6}$/i.test(color)
    )
      connections.accent(s.session, color)
  })
  ipcMain.handle('integration', async (event, action: unknown) => {
    if (!trusted(event, true)) throw Error('Invalid sender')
    const before = s.obsCoverRequested
    const result = await connections.run(action)
    if (s.obsCoverRequested !== before) refresh()
    return result
  })
  let choosingInk = false
  ipcMain.handle('stroke-models', async (e) => {
    const main = windows.get('main')
    if (!main || !trusted(e, true) || choosingInk) return
    choosingInk = true
    try {
      const choice = await dialog.showOpenDialog(main, {
        title: s.prefs.language === 'en' ? 'Choose both full6 and own2' : '同时选择 full6 和 own2 原版权重',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'bihua', extensions: ['bin'] }]
      })
      if (choice.canceled || !trusted(e, true)) return
      return (await readStrokes(choice.filePaths)) ?? []
    } catch {
      return []
    } finally {
      choosingInk = false
    }
  })
  // 调试端口开始监听时页面可能仍是 about:blank。复用预加载的首帧回执，
  // 避免调试器在 Vite 加载主页面及其工作线程期间暂停新目标。
  const hotPort = !app.isPackaged && process.env.ELECTRON_RENDERER_URL &&
    process.env.LIGHTMUSIC_DEBUG_OWNER === String(process.ppid)
    ? Number(app.commandLine.getSwitchValue('remote-debugging-port')) : 0
  let framePending = debugSnapshot || (Number.isInteger(hotPort) && hotPort > 0 && hotPort <= 65535)
  if (framePending) {
    ipcMain.on('snapshot-frame', (e) => {
      if (!framePending || !trusted(e, true)) return
      if (!debugSnapshot) {
        framePending = false
        console.info('LightMusic hot renderer ready', hotPort)
        startDebugStage(join(app.getAppPath(), 'out/folia'))
        return
      }
      try {
        fs.writeFileSync(join(app.getAppPath(), '.lightmusic-renderer-ready'), '')
        framePending = false
      } catch (error) {
        console.warn('无法通知调试器连接主窗口', error)
      }
    })
  }
  ipcMain.on('queue-resync', (e) => {
    if (!trusted(e)) return
    const w = BrowserWindow.fromWebContents(e.sender)
    if (!w) return
    syncSender(w)
    // 此时还可能只有启动占位。由本次主窗口的预加载脚本在界面挂载后回执。
    if (framePending && w === windows.get('main')) e.reply('snapshot-frame')
  })
  ipcMain.handle('initial', (e) => (trusted(e) ? s : undefined))
  // 对话框属于主框架，关闭时不得连带关闭宿主。
  let biliFrame: IpcMainInvokeEvent['senderFrame'] = null
  ipcMain.handle('bili-window', (e, term: unknown, title: unknown = '') => {
    if (
      !trusted(e, true) ||
      !installedSources.includes('BI') ||
      !isBiliDetailTerm(term) ||
      typeof title !== 'string' ||
      title.length > 240
    )
      return false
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
  connectDiagnostics(windowFor, recorder, root)
  connectHistory(windowFor, lib)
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
        // 迷你播放页仅能调整本次播放已有的本曲速度，不能创建、清除覆盖或调用其他播放工具。
        ...(windows.get('mini')?.webContents === e.sender && s.mini &&
        c.action === 'speed' && c.session === s.session && s.tools?.notes.speed &&
        quickPlaybackRates.includes(c.value)
          ? ['playbackTools']
          : []),
        ...(windows.get('mini')?.webContents === e.sender
          ? ['select', 'miniMenu', 'miniAction', 'volumeStep']
          : []),
        ...(windows.get('mini')?.webContents === e.sender &&
        (c.action === 'next' || c.action === 'release') &&
        Array.isArray(c.keys) &&
        c.keys.length === 1 &&
        Number.isInteger(c.version)
          ? ['queueEdit']
          : [])
      ].includes(c.type)
    )
      return '不可用'
    const parsed = (c.type === 'queueEdit' ? queueEditSchema : commandSchema).safeParse(c)
    if (!parsed.success) return '参数不正确'
    try {
      if (parsed.data.type === 'playDirectory' && parsed.data.key.startsWith('account:'))
        return await router.playDirectory(parsed.data.key.slice('account:'.length), sourceAccounts)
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
      return await fileImports.addFiles(
        Array.isArray(input) ? input : await pickMusic(windows.get('main')!, input)
      )
    } catch {
      return { kind: 'failed' }
    }
  })
  ipcMain.handle('drop', (e, files, list) =>
    trusted(e, true)
      ? fileImports.importFiles(
          z.array(z.string().max(32768)).max(20000).parse(files),
          z.string().max(512).optional().parse(list)
        )
      : ''
  )
  let detailsTask: { id: string; control: AbortController } | undefined
  ipcMain.on('cancel-netease', (e, id) => {
    if (trusted(e, true) && typeof id === 'string' && id.length <= 512 && detailsTask?.id === id)
      detailsTask.control.abort()
  })
  for (const channel of ['netease-info', 'netease-match']) {
    ipcMain.handle(channel, async (e, raw, selection: unknown) => {
      if (!trusted(e, true)) throw Error('source')
      const choices = channel === 'netease-match' ? matchSelection.optional().parse(selection) : undefined
      if (!sourceManifest('NC') && (!choices || Object.values(choices).includes('online')))
        throw Error('source')
      const id = z.string().min(1).max(512).parse(raw)
      if (active(s)?.id !== id || !Object.hasOwn(lib.data, id)) throw Error('track')
      const track = lib.data[id]
      const match = channel === 'netease-match'
      if (match ? !!track.source : track.source !== 'NC') throw Error('source')
      detailsTask?.control.abort()
      const control = new AbortController()
      detailsTask = { id, control }
      const signal = AbortSignal.any([control.signal, AbortSignal.timeout(match ? 90000 : 8000)])
      const session = s.session
      const current = () =>
        !signal.aborted && s.session === session && active(s)?.id === id && lib.data[id] === track
      try {
        if (match)
          return await localLibrary.fill.matchOne(track, signal, current, choices, lyrics, (data) => {
            // 手动打开的文件在当前会话固定，偏好留到下次播放生效。
            if (!current() || playback.songLyrics.manual(session)) return
            if (!data) return playback.songLyrics.loadSongLyrics(track, true)
            playback.songLyrics.cancel()
            s.lyricLookup = undefined
            s.lyricProvider = data.matchedSource
            displayLyrics(s, refresh, data)
          })
        const { info, other } = await withAccountReads('NC', () => neteaseDetails(track, signal))
        if (!current()) throw Error('cancelled')
        if (other) putSongs([other])
        return info
      } catch {
        // 禁止向渲染端传递文件名、摘要查询或上游响应。
        throw Error('NetEase details unavailable')
      } finally {
        if (detailsTask?.control === control) detailsTask = undefined
      }
    })
  }
  const cancelCatalogue = connectCatalogue(windowFor, lib, queries, catalogueView, {
    putSongs,
    refresh,
    isMini: (event) => trusted(event) && windows.get('mini')?.webContents === event.sender
  })
  const cancelSearch = connectSearch(windowFor, s, { catalogueCard, putSongs, refresh })
  return {
    sourceAccounts,
    stopStage,
    dispose() {
      detailsTask?.control.abort()
      cancelCatalogue()
      cancelSearch()
    }
  }
}
