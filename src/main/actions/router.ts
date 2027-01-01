import {
  changesPlayback, isDownloadAction, isAppearanceAction, isFoliaAction, isPluginConfiguration,
  isFavoriteAction, isHistoryAction, isCatalogAction, isMixAction, isStorageAction, isPlayerWindowAction
} from '../commandGroups'
import { createPlaybackIntents } from '../playback/requestIdentity'
import { createMediaRequests } from './mediaRequests'
import { createDownloadActions } from '../downloads/downloadActions'
import { cancelLxSearch, searchLx, takeLxTrack } from '../integrations/lx'
import type { PlaybackSession } from '../playback/session'
import type { PlayerWindows } from '../windows/playerWindows'
import { ask } from '../decision'
import { isXmLive } from '../../shared/ximalaya'
import { appendUnique, jotTracks, replaceListIds, scratchpadLimit } from '../../core/lists'
import type { BrowserWindow } from 'electron'
import type { PlaybackTools } from '../playback/playbackTools'
import { active, type Command, type Local } from '../../shared/model'
import { entries, chooseQueue } from '../../core/queue'
import type { QueueEdits } from '../../core/queueEdits'
import type { Library } from '../library/library'
import type { Favorites } from '../library/favorites'
import type { createDirectoryReader } from '../downloads/directoryReader'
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
  const { select, toggle, cancelSkip, allowLive, rememberMusic } = playback
  const { abortProbe, prepareVideo, unavailableVideo } = playback.video
  const intents = createPlaybackIntents(s, isExiting)
  const media = createMediaRequests({
    begin: intents.begin,
    state: s, video: playback.video, directories, putSongs, command, isExiting,
    lookup: id => Object.hasOwn(lib.data, id) ? lib.data[id] : undefined
  })
  const download = createDownloadActions({
    lib, cache, downloads, command, beginPlayback: intents.begin, refresh, finishCommand, isExiting, mainWindow
  })
  async function dispatch(c: Command, fromDownload = false): Promise<string> {
    if (isExiting()) return ''
    const main = mainWindow()
    // 兼容旧播放工具的切换命令，仍由设置处理器统一计算变更和副作用。
    if (c.type === 'playbackTools') {
      const key = c.action === 'private' ? 'privateControls' :
        c.action === 'contrast' ? 'highContrastCaptions' : c.action === 'remember' ? 'rememberLongMedia' : undefined
      if (key) return c.session === s.session && s.tools && active(s)
        ? settings({ type: 'settings', patch: { [key]: !s.prefs[key] } }) : ''
    }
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
        intents.invalidate()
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
    if (changesPlayback(c)) intents.invalidate()
    if (c.type === 'playMv' || c.type === 'downloadMv') return media.requestVideo(c.id, c.type === 'playMv')
    if (c.type === 'playDirectory') return media.playDirectory(c.key)
    if (c.type === 'downloadDirectory') return directories.downloadDirectory(c)
    if (isPlayerWindowAction(c)) return player.handle(c, main)
    if (isDownloadAction(c)) return download(c, main)
    if (isFavoriteAction(c) || isHistoryAction(c) || isCatalogAction(c)) return library(c, main)
    if (isPluginConfiguration(c) || isAppearanceAction(c) || isMixAction(c) || isStorageAction(c))
      return preferences(c, main)
    if (isFoliaAction(c)) return toolActions(c, main)
    switch (c.type) {
      case 'tags':
      case 'localDisplay':
      case 'recycle':
      case 'listEdit':
      case 'refreshTracks':
      case 'history':
      case 'saveImage':
      case 'libraryPage':
      case 'motto':
      case 'musicChapters':
      case 'playlistSync':
      case 'playlistFile':
      case 'musicSnapshot':
      case 'musicCare':
      case 'musicImport':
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
      case 'searchWebsite':
      case 'updateLink':
      case 'aboutLink':
      case 'fontList':
      case 'fontSystem':
      case 'fontImport':
      case 'fontDelete':
      case 'updateAction':
      case 'updates':
        return preferences(c, main)
      case 'openLyrics':
      case 'home':
      case 'fmRecord':
      case 'podcast':
      case 'offlineLyrics':
      case 'foliaEdit':
      case 'foliaProject':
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
    }
    if ('ids' in c) {
      if (!Array.isArray(c.ids) || !c.ids.every((id) => typeof id === 'string')) throw Error()
      const ids = c.ids.filter((id) => Object.hasOwn(lib.data, id))
      const list = s.lists.find((l) => l.id === c.list)
      if (c.type === 'play' && ids.length) {
        if (c.session !== undefined && c.session !== s.session) return ''
        const intent = intents.capture()
        cancelSkip()
        abortProbe()
        const pos = c.index || 0,
          target = ids[pos] || ids[0],
          video = lib.data[target]?.video
        if (tools.sleep.plan.remainingTracks && isXmLive(lib.data[target]) && !(await allowLive(target, () => !intent.stale())))
          return ''
        if (intent.stale()) return ''
        if (video) {
          const ready = await prepareVideo(target)
          if (intent.stale()) return ''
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
          if (intent.stale() && session === s.session) return ''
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
        default:
          return '操作不可用'
      }
    return finishCommand()
  }
  return { dispatch, playDirectory: media.playDirectory }
}
