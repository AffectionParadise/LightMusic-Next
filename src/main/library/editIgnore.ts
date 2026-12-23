import type { Library } from './library'
import { ask } from '../decision'
import { emptyFolder, type IgnoreEdit, type IgnoreReply } from '../../shared/localLibrary'
import { ignoreImpact, ignoreSource, writeIgnore } from '../../services/library/ignoreEditor'
import { join } from 'node:path'

export async function editIgnore(
  lib: Library,
  root: string,
  edit: IgnoreEdit,
  current: () => boolean,
  selected?: { id: string; file: string }
): Promise<IgnoreReply> {
  const tr = (zh: string, en: string) => (lib.s.prefs.language === 'en' ? en : zh)
  const stale = {
    error: tr('规则文件或曲库已变化，请重新读取。', 'The file or library changed. Reload to continue.')
  }
  const { id, file } = edit
  const picked = selected?.id === id && selected.file === file
  if (!picked && file !== '.foliaignore' && !lib.scans[id]?.files.includes(file)) return stale
  try {
    const source = await ignoreSource(root, file)
    if (edit.action === 'read') return source
    if (edit.version !== source.version) return stale
    const local = lib.s.lists.find((l) => l.id === 'local')
    if (!local) return stale
    const before = local.ids
    const revision = lib.tracksRevision
    const valid = () =>
      current() && lib.s.lists.includes(local) && local.ids === before && revision === lib.tracksRevision
    const tracks = Array.from(new Set(before)).flatMap((id) => (lib.data[id]?.path ? [lib.data[id]] : []))
    const options = lib.folderSettings[id] ?? emptyFolder()
    const { added, restored } = await ignoreImpact(root, file, edit.text, options, tracks)
    if (!valid()) return stale
    const marked = new Set(added)
    const lists = lib.s.lists.filter((l) => l !== local && l.ids.some((id) => marked.has(id)))
    const impact = {
      count: added.length,
      restored: restored.length,
      songs: added.slice(0, 6).map((id) => lib.data[id].title),
      lists: lists.map((l) => l.title)
    }
    if (edit.action === 'preview') return { impact }
    const remove = edit.action === 'remove'
    if (remove && !added.length) return stale
    const answer = await ask({
      kind: 'settings',
      title: remove
        ? tr('保存并移出本地音乐？', 'Save and remove from local music?')
        : tr('将规则写入音乐目录？', 'Write rules to this music folder?'),
      description: remove
        ? tr(
            '将新增忽略的 ' + added.length + ' 首歌曲移出本地音乐。原文件和其他歌单保留。',
            'Remove ' +
              added.length +
              ' newly excluded tracks from Local music. Files and other playlists stay intact.'
          )
        : tr(
            '仅影响后续扫描，已有曲目与原文件保留。',
            'Apply to future scans only. Existing tracks and media files stay intact.'
          ),
      items: [{ title: file, detail: join(root, file) }, ...impact.songs.map((title) => ({ title }))],
      confirm: remove ? tr('保存并移出', 'Save and remove') : tr('写入文件', 'Write file')
    })
    if (answer !== 'confirm') return {}
    if (!valid()) return stale
    if (remove) {
      const checked = await ignoreImpact(root, file, edit.text, options, tracks)
      if (checked.added.length !== added.length || checked.added.some((id, i) => id !== added[i]))
        return stale
    }
    await writeIgnore(root, file, edit.text, edit.version, valid)
    if (remove) local.ids = local.ids.filter((id) => !marked.has(id))
    const stats = lib.scans[id]
    if (stats && !stats.files.includes(file)) stats.files = [file, ...stats.files].slice(0, 100)
    return { saved: true }
  } catch {
    return {
      error: tr(
        '无法读取或写入。请检查规则、文件权限及外部修改。',
        'Check syntax, file access and external changes.'
      )
    }
  }
}
