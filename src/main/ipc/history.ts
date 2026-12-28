import { dialog, ipcMain } from 'electron'
import { writeFile } from 'node:fs/promises'
import { isoDay, validQuery } from '../../core/listeningRange'
import { validHistoryScope } from '../../shared/playHistory'
import type { Library } from '../library/library'
import type { MainWindowFor } from './mainWindow'

export function connectHistory(windowFor: MainWindowFor, lib: Pick<Library, 'historyBook' | 'data'>) {
  ipcMain.handle('history-page', (e, offset) => {
    if (!windowFor(e) || !Number.isSafeInteger(offset) || offset < 0)
      throw Error('Invalid history request')
    // 每条消息一页。长时间轴翻页时传递字符串，避免每个嵌套时段对象经 IPC 和 contextBridge 重复复制。
    return JSON.stringify(lib.historyBook.page(offset, lib.data))
  })
  ipcMain.handle('listening-report', (e, query, scope, details, library) => {
    if (!windowFor(e) || !validQuery(query)) throw Error('Invalid report request')
    if (scope !== undefined && !validHistoryScope(scope)) throw Error('Invalid history selection')
    if (details !== undefined && typeof details !== 'boolean') throw Error('Invalid report details')
    if (library !== undefined && typeof library !== 'boolean') throw Error('Invalid report library')
    return lib.historyBook.report(query, scope, details, new Date(), library)
  })
  ipcMain.handle('listening-poster', async (e, range, data) => {
    const main = windowFor(e)
    if (!main || !validQuery(range) || typeof range==='number' || range.kind!=='custom' || !(data instanceof Uint8Array) ||
        data.length > 8 * 1024 * 1024 || data.length < 24) throw Error('Invalid poster request')
    const bytes = Buffer.from(data)
    if (bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
        bytes.readUInt32BE(16) !== 1200 || bytes.readUInt32BE(20) !== 1600) throw Error('Invalid poster')
    const { canceled, filePath } = await dialog.showSaveDialog(main, {
      defaultPath: 'LightMusic-' + isoDay(range.day) + (range.end===range.day?'':'_'+isoDay(range.end)) + '.png',
      filters: [{ name: 'PNG', extensions: ['png'] }]
    })
    if (windowFor(e) !== main || canceled || !filePath) return false
    if (!/\.png$/i.test(filePath)) throw Error('Invalid file type')
    await writeFile(filePath, bytes)
    return true
  })
}
