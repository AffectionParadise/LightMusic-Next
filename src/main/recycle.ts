import { dialog, shell, type BrowserWindow } from 'electron'
import { lstat, realpath } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { active } from '../shared/model'
import type { Library } from './library'

async function identify(file: string) {
  if (
    !isAbsolute(file) ||
    file.startsWith('\\\\') ||
    !/[.](?:aiff?|m4[av]|mp[34]|wav|flac|ogg|opus|aac|webm|mkv|mov|flv|m3u8)$/i.test(file)
  )
    return
  const info = await lstat(file, { bigint: true })
  if (!info.isFile() || info.isSymbolicLink()) return
  const actual = await realpath(file)
  if (!isAbsolute(actual)) return
  return [actual, info.dev, info.ino, info.size, info.mtimeNs].join('/')
}
export async function recycle(win: BrowserWindow, lib: Library, ids: string[]) {
  const { s, data } = lib
  const en = s.prefs.language === 'en'
  const selected = new Set(ids)
  const valid = () => new Set(s.lists.find((l) => l.id === 'local')?.ids || [])
  const local = valid()
  const files = []
  for (const id of selected) {
    const file = data[id]?.path
    if (!local.has(id) || !file || active(s)?.id === id) continue
    const key = await identify(file).catch(() => undefined)
    if (key) files.push({ file, key, id })
  }
  if (!files.length)
    return en
      ? 'No eligible files. The current track is protected.'
      : '没有可移入回收站的文件，已保护当前曲目'
  const removed = new Set<string>()
  for (let i = 0; i < files.length; i += 12) {
    const batch = files.slice(i, i + 12)
    const r = await dialog.showMessageBox(win, {
      type: 'warning',
      message: en
        ? 'Move ' + batch.length + ' original files to the Recycle Bin?'
        : '将以下 ' + batch.length + ' 个原始文件移到回收站？',
      detail:
        batch.map((x) => x.file).join('\n') +
        '\n\n' +
        (en
          ? 'This affects files on disk. Separate lyric and subtitle files are kept.'
          : '此操作影响磁盘上的原文件。独立歌词和字幕文件将保留。'),
      buttons: en ? ['Cancel', 'Move to Recycle Bin'] : ['取消', '移到回收站'],
      cancelId: 0,
      defaultId: 0
    })
    if (r.response !== 1) break
    const allowed = valid()
    for (const { id, key, file } of batch) {
      try {
        if (
          !allowed.has(id) ||
          active(s)?.id === id ||
          data[id]?.path !== file ||
          (await identify(file)) !== key
        )
          continue
        await shell.trashItem(file)
        removed.add(id)
        data[id].missing = true
        s.tracks[id].missing = true
      } catch {
        /* Retain inaccessible items in their original lists. */
      }
    }
  }
  const list = s.lists.find((l) => l.id === 'local')
  if (list) list.ids = list.ids.filter((id) => !removed.has(id))
  const skipped = selected.size - removed.size
  return en
    ? 'Moved ' + removed.size + ' files, skipped ' + skipped
    : '已移到回收站 ' + removed.size + ' 个，跳过 ' + skipped + ' 个'
}
