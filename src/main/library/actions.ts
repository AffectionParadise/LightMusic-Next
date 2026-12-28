import type { PlaybackSession } from '../playback/session'
import { responseBytes as boundedBytes } from '../../services/media/remote'
import { browsePaused } from '../../core/browseMemory'
import { libraryPage } from '../../core/libraryPage'
import { historyAction } from './historyActions'
import { privateMode } from '../../shared/playHistory'
import { manageCatalogs } from './catalogs'
import type { LocalLibrary } from './localLibrary'
import type { MusicCare } from './musicCare'
import type { MusicImport } from './musicImport'
import { ask } from '../decision'
import { editList, replaceListIds } from '../../core/lists'
import { nativeImage, type BrowserWindow, dialog, shell } from 'electron'
import { extname } from 'node:path'
import fs from 'node:fs'
import { candidate as guideCandidate, firstCandidate } from '../../core/quickStart'
import { active, type Command } from '../../shared/model'
import type { Local } from '../../shared/model'
import { editTags } from '../work'
import { trimCache } from '../system'
import { recycle } from './recycle'
import type { QueueEdits } from '../../core/queueEdits'
import type { Library } from './library'
import type { Favorites } from './favorites'
import { setLocalDisplay } from './localDisplay'
import { exchangePlaylist } from './playlistFile'
import { songIds, trackKey } from '../../core/favorites'
import { scan, convert } from '../playback/media'
import { entityKey } from '../../shared/model'
import { entityPage } from '../../services/catalogue/otherCatalogue'
import { sourcePage } from '../../services/providers'
import type { createCatalogueQueries } from './catalogueQueries'
import type { createCatalogueView } from './catalogueView'
import { type createFileImports, pickMusic } from './fileImports'
import { historyCommand } from '../preferences/historyCommands'
import { checkFiles } from './checkFiles'
import { saveImage } from './saveImage'

export function createLibraryActions({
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
  hasCover,
  restoreCovers,
  restorePreferences,
  restart
}: {
  lib: Library
  refresh: () => void
  command: (c: Command, fromDownload?: boolean) => Promise<string>
  cache: string
  localLibrary: LocalLibrary
  favorites: Favorites
  queueEdits: QueueEdits
  fileImports: ReturnType<typeof createFileImports>
  putSongs: (tracks: Local[]) => void
  playback: PlaybackSession
  queries: ReturnType<typeof createCatalogueQueries>
  catalogueView: ReturnType<typeof createCatalogueView>
  finishCommand: () => string
  root: string
  musicCare: MusicCare
  musicImport: MusicImport
  hasCover: (id: string) => boolean
  restoreCovers: () => void
  restorePreferences: (packed: boolean) => void
  restart: () => void
}) {
  const s = lib.s
  const { entities, avatars, galleryArt } = catalogueView
  const { memoryRecords, playlistSync } = queries
  const {
    select,
    songLyrics: { loadSongLyrics }
  } = playback
  return async function handle(c: Command, main: BrowserWindow): Promise<string> {
    if (c.type === 'recycle') {
      const message = await recycle(lib, c.ids)
      refresh()
      return message
    }
    if (c.type === 'localDisplay') {
      const message = await setLocalDisplay(lib, c, cache, (bytes) => {
        const { width, height } = nativeImage.createFromBuffer(bytes).getSize()
        return width > 0 && height > 0 && width * height <= 32000000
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
    if (c.type === 'listEdit') {
      const list = s.lists.find((l) => l.id === c.id)
      if (!list) return ''
      const en = s.prefs.language === 'en'
      const { sort, desc } = s.prefs
      if (list.id === 'liked') {
        const updated = editList(list.ids, c, s.tracks, '', false)
        if (!updated) return en ? 'Favorites changed. Try again.' : '收藏已变化，请重新核对'
        const songs = songIds(list.ids, s.tracks)
        if (c.action === 'clear') return favorites.remove(songs.map(trackKey), true)
        if (c.action === 'remove') {
          const remaining = new Set(updated)
          return favorites.remove(songs.filter((id) => !remaining.has(id)).map(trackKey))
        }
        if (c.action === 'move' && !s.favoriteViews?.song?.match(/^(recent|title|artist)$/))
          return favorites.act({
            type: 'favoriteOrder',
            items: songIds(updated, s.tracks),
            snapshot: c.snapshot
          })
        return en ? 'Use the Favorites toolbar' : '请使用收藏工具栏'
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
          description: en
            ? 'Only this playlist will change. Files on disk are kept.'
            : '仅调整这份歌单，保留磁盘上的文件和其他歌单。',
          items: [
            {
              title: list.title,
              badge: ids.length + (en ? ' tracks' : ' 首')
            }
          ],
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
      if (c.action === 'check') return command({ type: 'checkFiles', list: 'history' })
      const result = await historyAction(lib, c, main)
      if (c.action === 'privacy' && privateMode(s)) memoryRecords.clear('lyrics')
      refresh()
      return result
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
      case 'clearHistory':
      case 'forgetSearch':
      case 'clearSection':
      case 'rememberSource':
      case 'clearSearch':
      case 'clearBrowsing':
        return historyCommand(c, lib, refresh, finishCommand)
      case 'saveImage':
        return saveImage(main, s, c.src, (key) => hasCover(key) || avatars.has(key) || galleryArt.has(key))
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
        const file = lib.data[c.id]
        if (!file?.path || !s.lists.find((l) => l.id === 'local')?.ids.includes(c.id)) return '[]'
        return JSON.stringify(
          file.chapters?.slice(0, 5000).map(({ label, time }) => ({ label, time })) ?? []
        )
      }
      case 'playlistSync':
        return playlistSync.run(
          c,
          lib,
          (key) => entities.get(key) ?? s.favorites.find((t) => entityKey(t) === key),
          (tracks) => putSongs(tracks),
          refresh
        )
      case 'playlistFile':
        return exchangePlaylist(c, main, lib, favorites, refresh)
      case 'musicSnapshot': {
        const en = s.prefs.language === 'en'
        const members = new Set(s.lists.find((l) => l.id === 'local')?.ids)
        if (!c.items.every((id) => members.has(id) && lib.data[id]?.path))
          return en ? 'Local library changed. Refresh the results.' : '曲库有变动，请重新查看结果'
        if (c.action === 'playlist') {
          s.lists.push({ id: crypto.randomUUID(), title: c.name, ids: c.items, kind: 'local' })
          refresh()
          return en ? 'Playlist created' : '已创建普通歌单'
        }
        const rows = c.items.map((id) => lib.data[id])
        if (rows.some((t) => /[\r\n]/.test(t.path!)))
          return en ? 'Unsupported path' : '文件路径包含换行，无法导出'
        const save = await dialog.showSaveDialog(main, {
          defaultPath: 'LightMusic.m3u8',
          filters: [{ name: 'UTF-8 playlist', extensions: ['m3u8'] }]
        })
        if (save.canceled || !save.filePath) return ''
        if (extname(save.filePath).toLowerCase() !== '.m3u8') return en ? 'Use .m3u8' : '请选择 .m3u8 文件'
        const content = rows
          .map(
            (t) =>
              '#EXTINF:' +
              Math.round(t.duration) +
              ',' +
              [t.artist, t.title]
                .filter(Boolean)
                .join(' - ')
                .replace(/[\r\n]/g, ' ') +
              '\n' +
              t.path
          )
          .join('\n')
        try {
          await fs.promises.writeFile(save.filePath, '#EXTM3U\n' + content + '\n', {
            flag: 'wx',
            mode: 0o600
          })
          return en ? 'Playlist exported' : '已导出歌单'
        } catch {
          return en ? 'Choose a new writable file' : '请使用未占用的新文件名，并检查写入权限'
        }
      }
      case 'musicCare':
        return musicCare.command(c, lib, localLibrary, refresh)
      case 'musicImport': {
        const before = lib.catalogs
        return musicImport.command(c, main, lib, cache, () => {
          if (before !== lib.catalogs) localLibrary.sync()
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
        return fileImports.importFiles(await pickMusic(main, c.type), c.list)
      case 'legacyFolder':
      case 'legacy': {
        const result = await lib.import(c.type === 'legacyFolder')
        if (typeof result === 'string') return result
        const imported = result.importedLists.find((list) =>
          list.ids.some((id) => guideCandidate(s.tracks[id]))
        )
        s.lastMigration = {
          revision: (s.lastMigration?.revision ?? 0) + 1,
          list: imported?.id,
          target: imported && firstCandidate(imported.ids.map((id) => s.tracks[id]))?.id
        }
        favorites.reset()
        localLibrary.fill.stop()
        localLibrary.sync()
        restoreCovers()
        restorePreferences(!!result.packed)
        if (result.packed) {
          playback.discardVideo()
          queueEdits.reset(s)
          select(s.current, false, s.time)
        }
        refresh()
        return result.message
      }
      case 'checkFiles':
        return checkFiles(lib, main, c.list, cache, queueEdits, refresh, select)
      case 'restore': {
        const result = await lib.restore()
        if (result === 'restart') {
          restart()
        }
        return result
      }
      case 'create': {
        const queueIds = new Map(s.queue.map((e) => [e.key, e.id]))
        if (c.name?.trim())
          s.lists.push({
            id: crypto.randomUUID(),
            title: c.name.trim().slice(0, 100),
            ids: c.fromQueue
              ? c.pending
                ? (s.queueView?.upcoming ?? [])
                    .map((key) => queueIds.get(key))
                    .filter((id): id is string => !!id)
                : s.queue.map((entry) => entry.id)
              : [],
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
      case 'favorite': {
        const item = entities.get(c.key) ?? s.favorites.find((e) => entityKey(e) === c.key)
        if (!item) return s.prefs.language === 'en' ? 'Item unavailable' : '资源不可用'
        return favorites.setEntity(item, c.value)
      }
      default:
        return '操作不可用'
    }
    return finishCommand()
  }
}
