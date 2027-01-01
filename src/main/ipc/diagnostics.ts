import { app, ipcMain, shell } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import catalog from '../../shared/catalog.json'
import type { DeveloperInfo } from '../../shared/model'
import { available as captionsAvailable } from '../../services/lyrics/captionEngine'
import type { DeveloperRecorder } from '../diagnostics/recordings'
import type { MainWindowFor } from './mainWindow'
import { backgroundTest } from '../windows/testWindow'

export function connectDiagnostics(windowFor: MainWindowFor, recorder: DeveloperRecorder, root: string) {
  ipcMain.on('diagnostic-heap', (e, id, bytes) => {
    if (windowFor(e)) recorder.heap(id, bytes)
  })
  ipcMain.handle('developer-recording', async (e, kind, action, after) => {
    if (!windowFor(e) || (kind !== 'memory' && kind !== 'runtime') ||
        !Number.isSafeInteger(after) || after < 0) throw Error('Invalid recording request')
    if (action === 'clear') recorder.clear(kind)
    else if (action === 'folder') {
      const folder = await recorder.folder(kind)
      if (await shell.openPath(folder)) throw Error('Cannot open log folder')
    } else if (action !== 'read') throw Error('Invalid recording action')
    return recorder.read(kind, after)
  })
  ipcMain.handle('developer-info', (e): DeveloperInfo => {
    if (!windowFor(e)) throw Error('窗口不可用')
    const has = (file: string) => existsSync(join(root, file))
    const win = process.platform === 'win32'
    return {
      version: app.getVersion(),
      packaged: app.isPackaged,
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      resources: {
        icons: has('logo.png') && (!win || has('logo.ico')),
        themes: catalog.themes.every((theme) => !theme.image || has('theme/images/' + theme.image)),
        updater: has('update.json') && has('update.cjs'),
        captions: captionsAvailable(),
        dictionary: existsSync(join(app.getAppPath(), 'node_modules/kuromoji/dict/base.dat.gz')),
        ...(win ? { gstreamer: has('gstreamer/bin/gst-launch-1.0.exe') } : {})
      }
    }
  })
  ipcMain.handle('open-developer-tools', (e) => {
    if (!windowFor(e)) throw Error('窗口不可用')
    if (backgroundTest) {
      // 让 Electron 负责工具页的关闭与销毁，同时避免分离窗口和重复聚焦。
      if (!e.sender.isDevToolsOpened()) e.sender.openDevTools({ mode: 'right', activate: false })
      return
    }
    if (e.sender.isDevToolsOpened()) e.sender.devToolsWebContents?.focus()
    else e.sender.openDevTools({ mode: 'detach' })
  })
}
