import { randomUUID } from 'node:crypto'
import { lstat, readFile, writeFile } from 'node:fs/promises'
import { dialog, type BrowserWindow } from 'electron'
import { appendUnique } from '../../core/lists'
import { playlistContents, playlistLimit, previewPlaylist } from '../../services/library/foliaPlaylist'
import { ask } from '../decision'
import type { Library } from './library'
import type { Favorites } from './favorites'
import type { Command } from '../../shared/model'

export async function exchangePlaylist(
  command: Extract<Command, { type: 'playlistFile' }>,
  win: BrowserWindow, lib: Library, favorites: Favorites, refresh: () => void
) {
  const s = lib.s
  const tr = (zh: string, en: string) => s.prefs.language === 'en' ? en : zh
  const changed = tr('曲库或歌单已变，请重新选择文件。', 'Library or playlist changed. Select the file again.')
  const limit = tr('文件上限为 8 MiB、20,000 项。', 'Files can contain up to 8 MiB and 20,000 entries.')
  try {
    if (command.action === 'export') {
      const list = s.lists.find(l => l.id === command.list)
      if (!list) return changed
      const total = list.ids.length
      const { preferJson, folia, m3u } = playlistContents(list.title, list.id === 'liked', list.ids.map(id => lib.data[id]))
      const choices = (preferJson ? [folia, m3u] : [m3u, folia]).filter(o => o.count && Buffer.byteLength(o.data) <= playlistLimit)
      if (!choices.length) return tr('没有可导出的音频条目。', 'No exportable audio entries. ') + limit
      const label = (n: number) => n + tr(' 首，跳过 ', ' tracks, skipped ') + (total - n)
      const format = (o: typeof folia) => o === folia ? 'Folia JSON' : 'M3U8'
      const answer = await ask({
        kind: 'playlist', title: tr('导出歌单', 'Export playlist') + ' · ' + list.title,
        description: tr(
          'Folia 保留来源编号和本地文件线索。M3U8 只含本地音频和完整路径，请妥善保管。两者都不包含音频文件。',
          'Folia includes provider IDs and local file hints. M3U8 contains full local audio paths. Keep it private. Neither format contains audio.'
        ),
        items: [folia, m3u].map(o => ({
          title: format(o), detail: label(o.count),
          reason: Buffer.byteLength(o.data) > playlistLimit ? limit : undefined
        })),
        confirm: format(choices[0]), alternate: choices[1] && format(choices[1])
      })
      const selected = answer === 'confirm' ? choices[0] : answer === 'alternate' ? choices[1] : undefined
      if (!selected) return ''
      const save = await dialog.showSaveDialog(win, {
        defaultPath: 'LightMusic' + selected.extension,
        filters: [{ name: format(selected), extensions: [selected === folia ? 'json' : 'm3u8'] }]
      })
      if (save.canceled || !save.filePath) return ''
      if (!save.filePath.toLowerCase().endsWith(selected === folia ? '.json' : '.m3u8'))
        return tr('请保留扩展名 ', 'Keep the file extension ') + selected.extension
      await writeFile(save.filePath, selected.data, { flag: 'wx', mode: 0o600 })
      return tr('已导出 ', 'Exported ') + label(selected.count)
    }

    const picked = await dialog.showOpenDialog(win, {
      properties: ['openFile'], filters: [{ name: 'Folia JSON / M3U8', extensions: ['json', 'm3u8', 'm3u'] }]
    })
    const path = picked.filePaths[0]
    if (picked.canceled || !path) return ''
    const file = await lstat(path)
    if (!file.isFile() || !file.size || file.size > playlistLimit) return limit
    const text = await readFile(path, 'utf8')
    const revision = lib.tracksRevision
    const script = s.lxSource
    const result = previewPlaylist(text, Object.values(lib.data), script?.enabled ? script.providers : [])
    const { name, favorite, tracks, skipped, snapshots, duplicates } = result
    const title = name || tr('导入的歌单', 'Imported playlist')
    const targets = s.lists.filter(l => favorite ? l.id === 'liked' :
      l.id !== 'local' && l.id !== 'liked' && l.title === title)
    const target = targets.length === 1 ? targets[0] : undefined
    const initial = target?.ids
    const ids = tracks.map(t => t.id)
    const merged = target && appendUnique(target.ids, ids)
    const merge = target && merged && merged.length > target.ids.length
      ? (favorite ? tr('并入我的收藏', 'Merge into Favorites') : tr('并入同名歌单', 'Merge by name')) +
        ' +' + (merged.length - target.ids.length) : undefined
    const create = tr('新建歌单', 'New playlist')
    const primaryMerge = favorite && !!merge
    const answer = await ask({
      kind: 'playlist', title: tr('导入歌单', 'Import playlist') + ' · ' + title,
      description: tr(
        '只新增条目，不覆盖已有曲目。仅保留信息的条目不能播放。不会连接文件中的服务器。',
        'Adds entries without replacing existing tracks. Snapshots cannot play. No server in the file will be contacted.'
      ),
      items: [
        { title: tr('将导入', 'Import') + ' · ' + tracks.length, detail: tr('仅保留信息', 'Snapshots only') + ' · ' + snapshots },
        { title: tr('跳过', 'Skipped') + ' · ' + skipped, detail: tr('重复', 'Duplicates') + ' · ' + duplicates },
        ...(result.linked ? [{ title: tr('洛雪标识匹配现有曲目', 'Existing tracks matched by LX ID') + ' · ' + result.linked,
          detail: tr('沿用原音源及其播放限制', 'Original sources and playback restrictions apply') }] : []),
        ...result.names.map(title => ({ title, reason: tr('无效、未匹配或存在歧义', 'Invalid, unmatched or ambiguous') }))
      ],
      confirm: tracks.length ? (primaryMerge ? merge : create) : undefined,
      alternate: primaryMerge ? create : merge
    })
    if (!tracks.length || (answer !== 'confirm' && answer !== 'alternate')) return ''
    if (result.linked && s.lxSource !== script)
      return tr('启用的洛雪脚本已变，请重新选择文件。', 'The active LX script changed. Select the file again.')
    const join = primaryMerge ? answer === 'confirm' : answer === 'alternate'
    if (revision !== lib.tracksRevision || (join && (!target || !merged || !s.lists.includes(target) || initial !== target.ids)))
      return changed
    const additions = tracks.filter(t => !Object.hasOwn(lib.data, t.id))
    const previous = s.lists
    try {
      if (additions.length) lib.add(additions)
      if (join && favorite) {
        await favorites.setTracks(ids, true)
        if (s.lists === previous) throw Error('Save failed')
      } else {
        s.lists = join
          ? previous.map(l => l === target ? { ...l, ids: merged! } : l)
          : [...previous, { id: randomUUID(), title, ids, kind: 'local' }]
        lib.save()
      }
    } catch {
      s.lists = previous
      for (const t of additions) {
        delete lib.data[t.id]
        delete s.tracks[t.id]
      }
      refresh()
      return tr('歌单保存失败，未应用导入。', 'Could not save the playlist. Import rolled back.')
    }
    refresh()
    return (join ? tr('已合并 ', 'Merged ') : tr('已新建 ', 'Created ')) + (join ? target!.title : title)
  } catch {
    return command.action === 'import'
      ? tr('无法读取歌单。请检查 Folia v1 或 UTF-8 M3U8 文件。', 'Check the Folia v1 or UTF-8 M3U8 file. ') + limit
      : tr('请选择可写的新文件名。', 'Choose a new writable filename. ') + limit
  }
}
