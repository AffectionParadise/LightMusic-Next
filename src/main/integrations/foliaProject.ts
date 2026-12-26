import { dialog, type BrowserWindow } from 'electron'
import { open, writeFile } from 'node:fs/promises'
import type { State, Command } from '../../shared/model'
import { foliaProject, foliaProjectLimit, projectParts } from '../../core/foliaProject'
import { parseSegmentationJson } from '../../core/lyricSegmentation'
import { requireSong, entries } from './foliaAiGeneration'

export async function transferFoliaProject(main: BrowserWindow, s: State, c: Extract<Command, { type: 'foliaProject' }>) {
  const current = () => {
    requireSong(s, c.track, c.session)
    return entries(s)
  }
  const original = current()
  const filters = [{ name: 'Folia', extensions: ['fia'] }]
  if (c.draft !== undefined) {
    const lines = parseSegmentationJson(c.draft, original.map(({ line }) => line.text))
    const text = foliaProject(original, lines, s.tracks[c.track].duration || 0)
    const save = await dialog.showSaveDialog(main, { defaultPath: 'LightMusic.fia', filters })
    if (save.canceled || !save.filePath) return ''
    const latest = current()
    if (!/\.fia$/i.test(save.filePath) || original.length !== latest.length ||
        original.some((entry, i) => entry.key !== latest[i].key)) throw Error('Changed')
    await writeFile(save.filePath, text, { mode: 0o600 })
    return JSON.stringify({ ok: true })
  }
  const pick = await dialog.showOpenDialog(main, { properties: ['openFile'], filters })
  if (pick.canceled || !pick.filePaths[0]) return ''
  if (!/\.fia$/i.test(pick.filePaths[0])) throw Error('Invalid project')
  const file = await open(pick.filePaths[0], 'r')
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > foliaProjectLimit) throw Error('Invalid size')
    const data = Buffer.alloc(stat.size)
    if ((await file.read(data)).bytesRead !== data.length) throw Error('Incomplete')
    return JSON.stringify({ ok: true, lines: projectParts(data.toString('utf8'), current()) })
  } finally {
    await file.close()
  }
}
