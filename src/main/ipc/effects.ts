import { dialog, ipcMain, net } from 'electron'
import { writeFile } from 'node:fs/promises'
import { validV4aExport, exportV4a } from '../../shared/v4aExport'
import type { Library } from '../library/library'
import { ddcService } from '../preferences/ddcLibrary'
import { saveV4aFolder } from '../preferences/v4aFolder'
import type { MainWindowFor } from './mainWindow'

export function connectEffects(windowFor: MainWindowFor, lib: Pick<Library, 's' | 'deviceEffects'>, profile: string, refresh: () => void) {
  const { s } = lib
  const ddc = ddcService(profile, (url, signal) =>
    net.fetch(url, { signal, credentials: 'omit', redirect: 'error' })
  )
  let savingV4a = false
  ipcMain.handle('export-v4a', async (e, options: unknown) => {
    const main = windowFor(e)
    if (!main || savingV4a || !validV4aExport(options)) throw Error('Invalid export')
    savingV4a = true
    try {
      if (options.format === 'folder') {
        const prefs = structuredClone(s.prefs)
        const choice = await dialog.showOpenDialog(main, {
          properties: ['openDirectory', 'createDirectory']
        })
        if (windowFor(e) !== main || choice.canceled || !choice.filePaths[0]) return false
        await saveV4aFolder(choice.filePaths[0], options.name, prefs)
        return true
      }
      const { filename, text } = exportV4a(s.prefs, options)
      const save = await dialog.showSaveDialog(main, {
        defaultPath: filename,
        filters: [{ name: 'ViPER4Android FX', extensions: [options.format] }]
      })
      if (windowFor(e) !== main || save.canceled || !save.filePath) return false
      if (!save.filePath.toLowerCase().endsWith('.' + options.format)) throw Error()
      await writeFile(save.filePath, text, { mode: 0o600 })
      return true
    } catch {
      throw Error('ViPER export failed')
    } finally {
      savingV4a = false
    }
  })
  ipcMain.handle('device-effects', (e, request: unknown) => {
    if (!windowFor(e) || !lib.deviceEffects.handle(s, request)) return false
    refresh()
    return true
  })
  ipcMain.handle('ddc-library', (e, request: unknown) => {
    if (!windowFor(e)) throw Error('Invalid sender')
    return ddc(request)
  })
}
