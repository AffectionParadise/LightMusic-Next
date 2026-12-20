import { dialog, type BrowserWindow } from 'electron'
import { open, rename, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { historyExportChunks } from '../../core/historyExport'
import type { HistoryAction } from '../../shared/playHistory'
import { active } from '../../shared/model'
import { ask } from '../decision'
import type { Library } from './library'

export async function historyAction(lib: Library, c: HistoryAction, main: BrowserWindow) {
  const { s, historyBook: book } = lib
  const { action, keys = [] } = c
  const en = s.prefs.language === 'en'
  if (action === 'privacy') {
    s.privateSession = !!c.enabled
    book.policy()
  } else if (action === 'undo') book.undo()
  else if (action === 'clearRecent') book.remove(action, [])
  else if (!keys.length) return ''
  else if (action === 'csv' || action === 'json') {
    const { filePath, canceled } = await dialog.showSaveDialog(main, {
      defaultPath: 'LightMusic-History.' + action,
      filters: [{ name: action.toUpperCase(), extensions: [action] }]
    })
    if (canceled || !filePath) return ''
    if (!filePath.toLowerCase().endsWith('.' + action))
      return en ? 'File extension must be .' + action : '文件扩展名应为 .' + action
    const rows = book.rows(keys)
    for (const e of rows) if (!e.started) e.position = lib.data[e.id]?.playbackNotes?.position || 0
    if (!rows.length) return en ? 'No records to export' : '没有可导出的记录'
    const temp = join(dirname(filePath), '.lightmusic-' + randomUUID() + '.tmp')
    let owned = false
    try {
      const file = await open(temp, 'wx', 0o600)
      owned = true
      try {
        await file.writeFile(historyExportChunks(rows, action), 'utf8')
      } finally {
        await file.close()
      }
      await rename(temp, filePath)
      owned = false
      return (en ? 'Records exported · ' : '已导出记录 · ') + rows.length
    } catch {
      if (owned) await unlink(temp).catch(() => {})
      return en ? 'Could not save history' : '无法保存历史记录'
    }
  } else if (action === 'playlist') {
    const ids = keys.filter((id) => Object.hasOwn(lib.data, id))
    if (!ids.length || !c.title) return en ? 'No tracks available' : '没有可添加的曲目'
    s.lists.push({ id: randomUUID(), title: c.title, ids, kind: 'local' })
    return (en ? 'Playlist created · ' : '已新建歌单 · ') + ids.length
  } else if (action === 'delete' || action === 'forget' || action === 'hide') {
    if (action === 'forget' || (action === 'delete' && keys.length > 1)) {
      const all = action === 'forget'
      const answer = await ask({
        kind: 'remove',
        danger: true,
        title:
          (all
            ? en
              ? 'Forget all plays of selected tracks?'
              : '删除所选曲目的全部历史？'
            : en
              ? 'Delete selected plays?'
              : '删除所选播放记录？') +
          ' · ' +
          keys.length,
        description: all
          ? en
            ? 'All plays and report totals for these tracks, including older reports, will be removed. Media files are kept.'
            : '删除这些曲目所有时间的播放记录与报告统计，包含旧版统计。保留磁盘文件。'
          : en
            ? 'Only the listening time contributed by these plays is removed from reports. Media files are kept.'
            : '仅从听歌报告扣除这些播放实际计入的时长。保留磁盘文件。',
        confirm: en ? 'Delete' : '删除'
      })
      if (answer !== 'confirm') return ''
    }
    book.remove(action, keys)
  } else if (action === 'finish' || action === 'reset' || action === 'dismiss') {
    book.resume(new Set(keys), action === 'finish' ? 'finished' : action === 'reset' ? 'reset' : 'hidden')
    for (const id of keys) {
      if (!Object.hasOwn(lib.data, id)) continue
      const t = lib.data[id]
      if (action !== 'dismiss') {
        if (t.playbackNotes) delete t.playbackNotes.position
        if (s.tools && active(s)?.id === id) delete s.tools.notes.position
        if (t.episodeReceipt) t.episodeReceipt.finished = action === 'finish' ? Date.now() : undefined
      }
    }
  }
  return ''
}
