import { dialog, type BrowserWindow } from 'electron'
import { open, writeFile } from 'node:fs/promises'
import { active, type State, type Local, type Command } from '../../shared/model'
import { privateMode } from '../../shared/playHistory'
import { ask } from '../decision'
import { AmllSearch } from '../../services/lyrics/amllSearch'
import { LocalAmllIndex, lyricArchive } from '../../services/lyrics/offlineLibrary'
import { foliaProject, foliaProjectLimit, projectParts, serializeFia } from '../../core/foliaProject'
import { foliaDocument } from '../../services/lyrics/foliaDocument'
import type { LyricsData } from '../../services/lyrics/lyricFormats'
import { parseSegmentationJson } from '../../core/lyricSegmentation'
import { requireSong, entries } from './foliaAiGeneration'

const filters = [{ name: 'Folia', extensions: ['fia'] }]
const database = new LocalAmllIndex()
const online = new AmllSearch()
let job: AbortController | undefined

export async function offlineLyrics(main: BrowserWindow, s: State, c: Extract<Command, { type: 'offlineLyrics' }>,
  data: Record<string, Local>, cached: (track: Local) => LyricsData | undefined) {
  if (c.action === 'cancel' || c.action === 'clear') {
    job?.abort()
    if (c.action === 'clear') {
      database.clear()
      online.clear()
    }
    return ''
  }
  if (job) throw Error('Busy')
  const task = job = new AbortController()
  const signal = task.signal
  try {
    if (c.action === 'online' || c.action === 'onlineSelect') {
      if (privateMode(s) || s.privateTrack) {
        online.clear()
        return JSON.stringify({ private: true })
      }
      const session = s.session
      try {
        const body = 'keyword' in c ? await online.find(c.keyword, signal)
          : { lines: await online.select(c.key, signal) }
        if (session !== s.session || privateMode(s) || s.privateTrack) {
          online.clear()
          return JSON.stringify({ changed: true })
        }
        return JSON.stringify({ ok: true, ...body })
      } catch {
        return signal.aborted ? '' : JSON.stringify({ failed: true })
      }
    }
    if (c.action === 'archive') {
      if (privateMode(s) || s.privateTrack) throw Error('Private session')
      const ids = c.scope === 'local' ? s.lists.find(list => list.id === 'local')?.ids ?? [] : s.queue.map(item => item.id)
      const tracks = [...new Set(ids)].map(id => data[id]).filter(t => t && (c.scope !== 'local' || t.path))
      if (!tracks.length) return JSON.stringify({ empty: true })
      if (tracks.length > 5000) return JSON.stringify({ tooMany: true })
      let folders = false
      if (tracks.some(t => t.path && t.folderRoot && t.folder)) {
        const en = s.prefs.language === 'en'
        const answer = await ask({
          kind: 'settings',
          title: en ? 'Organize the lyric archive' : '选择歌词归档方式',
          description: en
            ? 'Group by source, or include scanned library folder names. Folder names can reveal personal information. Absolute paths and audio are excluded.'
            : '按来源分组，或同时保留扫描时的相对目录。目录名可能包含个人信息。两种方式均不写入绝对路径和音频。',
          confirm: en ? 'By source' : '仅按来源',
          alternate: en ? 'Keep folders' : '保留相对目录'
        })
        if (signal.aborted || (answer !== 'confirm' && answer !== 'alternate')) return ''
        folders = answer === 'alternate'
      }
      const pick = await dialog.showSaveDialog(main, {
        defaultPath: 'LightMusic-Lyrics.zip', filters: [{ name: 'ZIP', extensions: ['zip'] }]
      })
      if (pick.canceled || !pick.filePath || signal.aborted) return ''
      if (!/\.zip$/i.test(pick.filePath)) throw Error('Invalid file type')
      const { count, skipped, bytes } = await lyricArchive(tracks, cached, signal, folders)
      if (signal.aborted || privateMode(s) || s.privateTrack) return ''
      await writeFile(pick.filePath, bytes, { mode: 0o600 })
      return JSON.stringify({ ok: true, count, skipped })
    }
    if (c.action === 'select') {
      const lines = await database.select(c.key)
      return signal.aborted ? '' : JSON.stringify({ ok: true, lines })
    }
    if (c.action === 'scan' || c.action === 'find') {
      if (c.action === 'scan') {
        const pick = await dialog.showOpenDialog(main, { properties: ['openDirectory'] })
        if (pick.canceled || !pick.filePaths[0] || signal.aborted) return ''
        await database.scan(pick.filePaths[0], signal)
      }
      const song = active(s)
      return JSON.stringify({ ok: true, ...database.find(c.keyword, song && data[song.id]) })
    }
    return ''
  } catch (error) {
    if (signal.aborted) return ''
    throw error
  } finally {
    if (job === task) job = undefined
  }
}

export async function editFoliaProject(
  main: BrowserWindow, s: State, c: Extract<Command, { type: 'foliaEdit' }>, preview: (data: LyricsData) => void
) {
  if (c.action === 'read') {
    const text = await pickProject(main)
    if (!text) return ''
    const { voices } = foliaDocument(text)
    return JSON.stringify({ ok: true, lines: voices })
  }
  if (Buffer.byteLength(c.document) > foliaProjectLimit) throw Error('Invalid size')
  const data = foliaDocument(c.document)
  if (c.action === 'preview') {
    requireSong(s, c.track, c.session)
    preview(data)
  } else {
    // Re-serialize projected fields only. The renderer cannot choose a path or write arbitrary bytes.
    const text = serializeFia(data.voices!, 0)
    const save = await dialog.showSaveDialog(main, { defaultPath: 'LightMusic.fia', filters })
    if (save.canceled || !save.filePath) return ''
    if (!/\.fia$/i.test(save.filePath)) throw Error('Invalid file type')
    await writeFile(save.filePath, text, { mode: 0o600 })
  }
  return JSON.stringify({ ok: true })
}

export async function transferFoliaProject(main: BrowserWindow, s: State, c: Extract<Command, { type: 'foliaProject' }>) {
  const current = () => {
    requireSong(s, c.track, c.session)
    return entries(s)
  }
  const original = current()
  if (c.draft !== undefined) {
    const lines = parseSegmentationJson(c.draft, original.map(({ line }) => line.text))
    const { title, artist, album, duration } = s.tracks[c.track]
    const text = foliaProject(original, lines, duration || 0, {
      song: { title, artist, album },
      offsetMs: s.prefs.offset ? Math.round(-s.prefs.offset * 1000) : undefined
    })
    const save = await dialog.showSaveDialog(main, { defaultPath: 'LightMusic.fia', filters })
    if (save.canceled || !save.filePath) return ''
    const latest = current()
    if (!/\.fia$/i.test(save.filePath) || original.length !== latest.length ||
        original.some((entry, i) => entry.key !== latest[i].key)) throw Error('Changed')
    await writeFile(save.filePath, text, { mode: 0o600 })
    return JSON.stringify({ ok: true })
  }
  const text = await pickProject(main)
  return text ? JSON.stringify({ ok: true, lines: projectParts(text, current()) }) : ''
}

async function pickProject(main: BrowserWindow) {
  const pick = await dialog.showOpenDialog(main, { properties: ['openFile'], filters })
  if (pick.canceled || !pick.filePaths[0]) return ''
  if (!/\.fia$/i.test(pick.filePaths[0])) throw Error('Invalid project')
  const file = await open(pick.filePaths[0], 'r')
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > foliaProjectLimit) throw Error('Invalid size')
    const data = Buffer.alloc(stat.size)
    if ((await file.read(data)).bytesRead !== data.length) throw Error('Incomplete')
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } finally {
    await file.close()
  }
}
