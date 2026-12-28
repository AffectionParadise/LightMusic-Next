import { cancelLxSearch, searchLx, takeLxTrack } from '../integrations/lx'
import type { PlaybackSession } from '../playback/session'
import type { PlayerWindows } from '../windows/playerWindows'
import { canManage } from '../../shared/downloadCenter'
import { ask } from '../decision'
import { isXmLive } from '../../shared/ximalaya'
import { appendUnique, jotTracks, replaceListIds, scratchpadLimit } from '../../core/lists'
import { type BrowserWindow, dialog, shell } from 'electron'
import { acceptsJob } from '../../shared/download'
import { isLyricFormat } from '../../shared/lyricFiles'
import { extname } from 'node:path'
import fs from 'node:fs'
import type { PlaybackTools } from '../playback/playbackTools'
import { active, type Command } from '../../shared/model'
import type { Local } from '../../shared/model'
import { entries, chooseQueue } from '../../core/queue'
import type { QueueEdits } from '../../core/queueEdits'
import type { Library } from '../library/library'
import type { Favorites } from '../library/favorites'
import { scan } from '../playback/media'
import { serviceError, mediaIssue } from '../../services/online'
import type { createDirectoryReader } from '../downloads/directoryReader'
import { canQueueDirectorySong } from '../playback/directoryPlay'
import { KugouMemberError, memberRestrictionMessage } from '../../shared/sourceAccounts'
import { linkedVideo } from '../../services/media/mvDetails'
import type { Downloads } from '../downloads/downloads'

type CommandHandler = (c: Command, main: BrowserWindow) => Promise<string>
export type CommandRouter = ReturnType<typeof createCommandRouter>
export function createCommandRouter({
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
  mainWindow,
  settings,
  library,
  preferences,
  toolActions
}: {
  lib: Library
  refresh: () => void
  isExiting: () => boolean
  command: (c: Command, fromDownload?: boolean) => Promise<string>
  directories: ReturnType<typeof createDirectoryReader>
  putSongs: (tracks: Local[]) => void
  cache: string
  downloads: Downloads
  playback: PlaybackSession
  favorites: Favorites
  tools: PlaybackTools
  queueEdits: QueueEdits
  finishCommand: () => string
  player: PlayerWindows
  mainWindow: () => BrowserWindow
  settings: (c: Command) => Promise<string>
  library: CommandHandler
  preferences: CommandHandler
  toolActions: CommandHandler
}) {
  const s = lib.s
  const order = queueEdits.order
  let downloadRequest = 0
  const { select, toggle, cancelSkip, allowLive, rememberMusic } = playback
  const { abortProbe, prepareVideo, unavailableVideo } = playback.video
  async function playDirectory(key: string) {
    const task = playback.video.begin()
    const session = s.session,
      queue = s.queue,
      request = ++downloadRequest
    const en = s.prefs.language === 'en'
    const stale = () =>
      task.signal.aborted ||
      isExiting() ||
      session !== s.session ||
      request !== downloadRequest ||
      queue !== s.queue
    try {
      const result = await directories.directoryTracks(key, task, 'play')
      if (stale()) return ''
      if (!result) return en ? 'Reopen this directory and try again' : '请重新打开此目录后重试'
      const songs = result.songs.filter((t) => canQueueDirectorySong(t, result.source))
      if (!songs.length) return en ? 'No playable songs in this directory' : '这个目录没有可播放的歌曲'
      putSongs(songs)
      const skipped = result.missing + result.songs.length - songs.length
      return command({
        type: 'play',
        ids: songs.map((t) => t.id),
        session,
        origin: result.name.slice(0, 180)
      }).then((message) => {
        if (message || !skipped || s.session === session || active(s)?.id !== songs[0].id) return message
        return en
          ? `Skipped ${skipped} unavailable track${skipped === 1 ? '' : 's'}`
          : `已跳过 ${skipped} 首不可用歌曲`
      })
    } catch (error) {
      if (stale()) return ''
      if (error instanceof KugouMemberError) return memberRestrictionMessage(en, error.restriction)
      if (error instanceof Error && error.message === 'Directory preview')
        return en
          ? 'Only part of this directory is available. Open it to choose tracks.'
          : '来源仅提供部分内容，请进入详情选择播放'
      if (error instanceof Error && error.message === 'Directory limit')
        return en ? 'Directory too large. Select tracks to play.' : '目录过大，请进入详情分批选择播放'
      return en ? 'Could not load the full directory. Try again.' : '未能完整读取目录，请稍后重试'
    } finally {
      playback.video.finish(task)
    }
  }
  async function dispatch(c: Command, fromDownload = false): Promise<string> {
    const main = mainWindow()
    if (
      c.type === 'settings' ||
      c.type === 'resetSettingsPage' ||
      c.type === 'settingsSession' ||
      c.type === 'uiZoom' ||
      c.type === 'volumeStep' ||
      c.type === 'effectProfile'
    )
      return settings(c)
    if (c.type === 'queueEdit') {
      if (c.version !== undefined && c.version !== s.queueView?.version)
        return s.prefs.language === 'en' ? 'Queue changed. Try again.' : '队列已更新，请重新选择'
      if (c.action === 'clear' || c.action === 'restore') {
        downloadRequest++
        abortProbe()
        playback.discardVideo()
      }
      if (
        c.action === 'retry' &&
        c.keys?.includes(s.current) &&
        s.error &&
        c.version === s.queueView?.version
      ) {
        toggle()
        return ''
      }
      const result = queueEdits.edit(s, c, (key, play, time) =>
        select(key, play, time, { explicit: !play })
      )
      refresh()
      return result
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
    if (c.type === 'playMv' || c.type === 'downloadMv') {
      const song = Object.hasOwn(lib.data, c.id) ? lib.data[c.id] : undefined
      if (!song) return unavailableVideo()
      const play = c.type === 'playMv'
      const controller = play ? playback.video.begin() : new AbortController()
      if (play) downloadRequest++
      const session = s.session,
        token = downloadRequest
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(9000)])
      try {
        const video = await linkedVideo(song, play ? 'play' : 'download', signal)
        if (play && (controller.signal.aborted || s.session !== session || token !== downloadRequest))
          return ''
        putSongs([video])
        return command(
          play ? { type: 'play', ids: [video.id], session } : { type: 'download', id: video.id }
        )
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
        playback.video.finish(controller)
      }
    }
    if (c.type === 'playDirectory') return playDirectory(c.key)
    if (c.type === 'downloadDirectory') return directories.downloadDirectory(c)
    if (c.type === 'queueDownloads') {
      try {
        return await downloads.enqueue(c)
      } finally {
        refresh()
      }
    }
    if (c.type === 'downloadCenter') {
      try {
        const op = c.operation
        if (op === 'offline' || op === 'append' || op === 'addTo') {
          const session = s.session
          const request = op === 'offline' ? ++downloadRequest : downloadRequest
          const keys = c.jobIds ? new Set(c.jobIds) : null
          const chosen = s.jobs.filter((j) => (!keys || keys.has(j.id)) && canManage(j, op))
          const paths = new Map<string, string>()
          for (const j of chosen) {
            const path = await downloads.completed(j.id)
            if (path) paths.set(path, j.id)
          }
          if (!paths.size) return s.prefs.language === 'en' ? 'No linked media' : '没有可播放的关联文件'
          const rows = await scan([...paths.keys()], { ...s.prefs, recursive: false, minimum: 0 }, cache)
          const valid = rows.filter(
            (t) => t.path && paths.has(t.path) && lib.published[paths.get(t.path)!] === t.path
          )
          if (!valid.length || (op === 'offline' && (session !== s.session || request !== downloadRequest)))
            return ''
          const audio = valid.filter((t) => !t.video)
          const media = op === 'offline' && audio.length ? audio : valid
          lib.add(media)
          const ids = media.map((t) => t.id)
          if (op === 'addTo') {
            if (!s.lists.some((l) => l.id !== 'local' && l.id === c.target)) return ''
            return command({ type: 'addTo', ids, list: c.target }, true)
          }
          if (op === 'append') return command({ type: 'append', ids }, true)
          return command({ type: 'play', ids, session })
        }
        return await downloads.operations(c)
      } catch (error) {
        return (error as NodeJS.ErrnoException)?.code === 'EEXIST'
          ? s.prefs.language === 'en'
            ? 'Choose a new file name'
            : '文件已存在，请选择新文件名'
          : s.prefs.language === 'en'
            ? 'Check file format and permissions'
            : '操作失败，请检查文件格式和读写权限'
      } finally {
        refresh()
      }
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
        const label = cancel ? (en ? 'Cancel downloads' : '取消下载') : en ? 'Retry' : '重试'
        const answer = await ask({
          kind: action,
          title: en
            ? (cancel ? 'Cancel ' : 'Retry ') + selected.length + ' downloads?'
            : (cancel ? '取消 ' : '重试 ') + selected.length + ' 个下载任务？',
          description: cancel
            ? en
              ? 'You can download these items again later.'
              : '停止所选任务，之后可以重新下载。'
            : en
              ? 'Restart interrupted and failed downloads.'
              : '重新下载已中断或失败的任务。',
          items: selected.map((j) => ({ title: j.title })),
          danger: cancel,
          cancel: cancel ? (en ? 'Keep downloading' : '继续下载') : undefined,
          confirm: label
        })
        if (answer !== 'confirm') return ''
      }
      if (action === 'cancel') downloads.hold(selected, true)
      else downloads.batch(action, selected)
      refresh()
      return ''
    }
    switch (c.type) {
      case 'tags':
      case 'localDisplay':
      case 'recycle':
      case 'listEdit':
      case 'refreshTracks':
      case 'history':
      case 'favoriteCopy':
      case 'favoritePin':
      case 'favoriteReplay':
      case 'favoriteUndo':
      case 'favoriteSort':
      case 'favoriteRemove':
      case 'favoriteOrder':
      case 'clearHistory':
      case 'forgetSearch':
      case 'clearSection':
      case 'rememberSource':
      case 'clearSearch':
      case 'clearBrowsing':
      case 'saveImage':
      case 'libraryPage':
      case 'motto':
      case 'musicChapters':
      case 'playlistSync':
      case 'playlistFile':
      case 'musicSnapshot':
      case 'musicCare':
      case 'musicImport':
      case 'librarySettings':
      case 'catalogDefaults':
      case 'catalogFile':
      case 'catalogRules':
      case 'catalogIgnore':
      case 'catalogWatch':
      case 'catalogRoots':
      case 'files':
      case 'folder':
      case 'legacyFolder':
      case 'legacy':
      case 'checkFiles':
      case 'restore':
      case 'create':
      case 'rename':
      case 'delete':
      case 'reveal':
      case 'convert':
      case 'sourcePage':
      case 'favorite':
        return library(c, main)
      case 'lxSearch':
        return searchLx(c.id, c.query, c.token, s.prefs.language === 'en')
      case 'lxSearchCancel':
        cancelLxSearch(c.token)
        return ''
      case 'lxPlay': {
        const song = takeLxTrack(c.token, c.key)
        if (!song)
          return s.prefs.language === 'en'
            ? 'Search again or select another track.'
            : '请重新搜索或选择其他曲目'
        putSongs([song])
        return command({ type: 'play', ids: [song.id], session: s.session })
      }

      case 'starStyle':
      case 'foliaSync':
      case 'graphicsAdapter':
      case 'transferPrefs':
      case 'exportDisplay':
      case 'importDisplay':
      case 'backup':
      case 'pipewireProbe':
      case 'streamMetrics':
      case 'chooseCacheFolder':
      case 'defaultCacheFolder':
      case 'cacheLocation':
      case 'mixFile':
      case 'mixModels':
      case 'openMixModels':
      case 'openCacheFolder':
      case 'clearMemoryRecords':
      case 'storageReport':
      case 'clearStorage':
      case 'cacheUsage':
      case 'clearCache':
      case 'searchWebsite':
      case 'updateLink':
      case 'aboutLink':
      case 'fontList':
      case 'fontSystem':
      case 'fontImport':
      case 'fontDelete':
      case 'lxCancel':
      case 'lxExport':
      case 'lxVerify':
      case 'lxSelect':
      case 'lxDelete':
      case 'lxImportUrl':
      case 'lxImport':
      case 'lxRemove':
      case 'lxToggle':
      case 'updateAction':
      case 'updates':
      case 'picture':
      case 'wallpaper':
      case 'themeFolder':
      case 'importTheme':
      case 'exportFolder':
      case 'exportTheme':
      case 'saveEffect':
      case 'dropEffect':
      case 'copyTheme':
      case 'starTheme':
      case 'deleteTheme':
      case 'archiveTheme':
        return preferences(c, main)
      case 'openLyrics':
      case 'home':
      case 'fmRecord':
      case 'podcast':
      case 'offlineLyrics':
      case 'foliaEdit':
      case 'foliaProject':
      case 'foliaAiConfigure':
      case 'foliaAiClearKey':
      case 'foliaAiStatus':
      case 'foliaAiTest':
      case 'foliaAiModels':
      case 'foliaAiCancel':
      case 'saveLyricSegments':
      case 'foliaAiGenerate':
      case 'saveSongTheme':
      case 'captionCorrection':
      case 'albumMeasurement':
      case 'styleEstimate':
      case 'styleDirector':
      case 'measurement':
      case 'playbackTools':
      case 'subtitle':
        return toolActions(c, main)
      case 'cancelProbe':
      case 'closeVideo':
      case 'previous':
      case 'next':
      case 'switchSource':
      case 'stop':
      case 'toggle':
      case 'select':
      case 'importReadings':
      case 'exportReadings':
      case 'saveReadings':
      case 'lyricGraphic':
      case 'lyricText':
      case 'placeLyric':
      case 'seek':
        return playback.handle(c, main)
      case 'videoPip':
      case 'recenter':
      case 'miniMenu':
      case 'trackCredit':
      case 'miniAction':
      case 'islandPosition':
      case 'island':
      case 'mini':
      case 'desktop':
      case 'unlock':
      case 'musicAccounts':
      case 'main':
      case 'closeChoice':
      case 'close':
      case 'quit':
      case 'mainClickThrough':
      case 'fullscreen':
      case 'wallpaperMode':
      case 'min':
      case 'max':
        return player.handle(c, main)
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
        if (tools.sleep.plan.remainingTracks && isXmLive(lib.data[target]) && !(await allowLive(target)))
          return ''
        if (video) {
          const ready = await prepareVideo(target)
          if (!ready) return ready === false ? unavailableVideo() : ''
          rememberMusic()
        } else playback.discardVideo()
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
        const changed =
          s.queue.length !== selected.queue.length ||
          s.queue.some((e, i) => e.key !== selected.queue[i]?.key)
        const replaced = changed && !fromDownload && (!c.doubleClick || s.prefs.doubleClick === 'source')
        if (replaced && !video && order.plan.pins.length) {
          const en = s.prefs.language === 'en'
          const count = order.plan.pins.length,
            version = s.queueView?.version,
            session = s.session
          const answer = await ask({
            kind: 'remove',
            title: en ? 'Replace the queue?' : '替换播放队列？',
            description: en
              ? 'This replaces ' + count + ' pending requests. Use Undo queue change to restore them.'
              : '将替换 ' + count + ' 项手动点播，可用「撤销队列修改」恢复。',
            confirm: en ? 'Replace and play' : '替换并播放'
          })
          if (answer !== 'confirm') return ''
          if (version !== s.queueView?.version || session !== s.session)
            return en ? 'Queue changed. Try again.' : '队列已更新，请重新选择'
        }
        if (changed && s.queue.length && !video) queueEdits.remember(s, 'replace')
        if (video || !s.queue.length) queueEdits.invalidate()
        s.queue = selected.queue
        if (replaced || video) order.reset(selected.key)
        else order.choose(selected.key)
        lib.historyBook.finish('changed')
        lib.historyBook.setOrigin(c.origin || list?.title, c.list)
        select(selected.key, true, c.position ?? 0, { explicit: c.position !== undefined, requested: true })
      } else if (c.type === 'append' || c.type === 'insert') {
        if (!ids.length) return ''
        queueEdits.remember(s, c.type)
        const next = entries(ids)
        const i = c.type === 'insert' ? s.queue.findIndex((e) => e.key === s.current) + 1 : s.queue.length
        s.queue = s.queue.slice(0, i).concat(next, s.queue.slice(i))
        order.schedule(
          next.map((e) => e.key),
          c.type === 'insert' ? 'next' : 'tail'
        )
      } else if (c.type === 'like') {
        return favorites.setTracks(ids, c.value)
      } else if (c.type === 'remove') {
        if (list?.id === 'liked') return favorites.setTracks(ids, false)
        if (list)
          replaceListIds(
            list,
            list.ids.filter((x) => !ids.includes(x))
          )
        if (c.list === 'history') {
          lib.historyBook.remove('hide', ids)
        }
      } else if ((c.type === 'jot' || (c.type === 'addTo' && list?.id === 'scratchpad')) && ids.length) {
        const en = s.prefs.language === 'en'
        const { added, duplicate, rejected } = jotTracks(s.lists, ids, en, c.origin)
        if (added) refresh()
        if (!duplicate && !rejected) return ''
        return [
          en ? 'Added to Listen later · ' + added : '稍后再听新增 ' + added + ' 首',
          duplicate && (en ? 'Duplicates · ' + duplicate : '重复 ' + duplicate + ' 首'),
          rejected &&
            (en
              ? 'Limit ' + scratchpadLimit + ', skipped ' + rejected
              : '已达 ' + scratchpadLimit + ' 首上限，未加入 ' + rejected + ' 首')
        ]
          .filter(Boolean)
          .join(' · ')
      } else if (c.type === 'addTo' && list) {
        if (list.id === 'liked') return favorites.setTracks(ids, true)
        list.ids = appendUnique(list.ids, ids)
      } else if (c.type === 'unqueue') {
        queueEdits.edit(s, { type: 'queueEdit', action: 'remove', keys: c.ids }, select)
      } else if (c.type === 'reorder') {
        const byKey = new Map(s.queue.map((e) => [e.key, e]))
        if (
          c.ids.length === s.queue.length &&
          new Set(c.ids).size === s.queue.length &&
          c.ids.every((k) => byKey.has(k))
        ) {
          if (c.ids.some((k, i) => s.queue[i].key !== k)) {
            queueEdits.remember(s, 'reorder')
            s.queue = c.ids.map((k) => byKey.get(k)!)
          }
        }
      }
    } else
      switch (c.type) {
        case 'undo':
        case 'reverse':
        case 'clear':
        case 'dedupe': {
          if (c.type === 'clear') playback.discardVideo()
          const result = queueEdits.edit(s, { type: 'queueEdit', action: c.type }, select)
          if (result) return result
          break
        }
        case 'downloadLyric':
          await downloads.enqueue({ type: 'queueDownloads', ids: [c.id], lyrics: true })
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
          await downloads.enqueue({ type: 'queueDownloads', ids: [c.id] })
          break
        case 'retry':
          downloads.retry(c.id)
          break
        case 'cancel':
          downloads.hold(
            s.jobs.filter((j) => j.id === c.id),
            true
          )
          break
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
        case 'videoFolder':
        case 'downloadFolder': {
          const folder = (c.type === 'videoFolder' && lib.videoFolder) || lib.folder
          await fs.promises.mkdir(folder, { recursive: true })
          return shell.openPath(folder)
        }
        default:
          return '操作不可用'
      }
    return finishCommand()
  }
  return { dispatch, playDirectory }
}
