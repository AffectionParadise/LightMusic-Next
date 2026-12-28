import { type BrowserWindow, dialog } from 'electron'
import fs from 'node:fs'
import { active, type Command } from '../../shared/model'
import { displayLyrics } from '../work'
import { parseReadings } from '../../core/japanese'
import type { Library } from '../library/library'

export async function readingCommand(
  c: Command,
  lib: Library,
  main: BrowserWindow,
  refresh: () => void
): Promise<string> {
  const s = lib.s
  switch (c.type) {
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
    default:
      throw Error('不支持的命令')
  }
}
