import { scanOptions } from './catalogs'
import { ask } from '../decision'
import { appendUnique } from '../../core/lists'
import { type BrowserWindow, dialog } from 'electron'
import fs from 'node:fs'
import { importOutcome, type ImportOutcome } from '../../core/quickStart'
import type { Library } from './library'
import type { Favorites } from './favorites'
import { importCopies } from './importCopies'
import { scan } from '../playback/localConversion'

export async function pickMusic(main: BrowserWindow, kind: 'files' | 'folder') {
  const r = await dialog.showOpenDialog(main, {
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

export function createFileImports(lib: Library, favorites: Favorites, cache: string, refresh: () => void) {
  const s = lib.s
  async function addFiles(paths: string[], listId = 'local'): Promise<ImportOutcome> {
    if (!paths.length) return { kind: 'cancelled' }
    const list = s.lists.find((l) => l.id === listId)
    if (!list) return { kind: 'listMissing' }
    const scanned = (await scan(paths, s.prefs, cache, scanOptions(lib))).filter(
      (t) => listId !== 'local' || !lib.excludedMusic.has(t.id)
    )
    if (!s.lists.includes(list)) return { kind: 'listMissing' }
    if (!scanned.length && paths.length === 1) {
      try {
        await fs.promises.access(paths[0], fs.constants.R_OK)
      } catch {
        return { kind: 'failed' }
      }
      if (!s.lists.includes(list)) return { kind: 'listMissing' }
    }
    const data = lib.data
    const tracks = await importCopies(data, scanned, s.prefs.language === 'en', ask)
    if (!tracks || data !== lib.data) return { kind: 'cancelled' }
    if (!s.lists.includes(list)) return { kind: 'listMissing' }
    const result = importOutcome(tracks, list.ids)
    lib.add(tracks.filter((t) => data[t.id] !== t))
    if (list.id === 'liked') {
      const before = s.favoriteNotice?.id
      await favorites.setTracks(
        tracks.map((t) => t.id),
        true
      )
      if (s.favoriteNotice?.id !== before && s.favoriteNotice?.error) return { kind: 'failed' }
    } else
      list.ids = appendUnique(
        list.ids,
        tracks.map((t) => t.id)
      )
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

  return { addFiles, importFiles }
}
