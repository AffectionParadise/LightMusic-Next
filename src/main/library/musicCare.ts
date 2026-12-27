import type { MusicCareCommand } from '../../shared/localLibrary'
import { randomUUID } from 'node:crypto'
import { trackChanged } from '../../core/queueTransfer'
import { publicInfo } from './library'
import { identicalFiles } from '../../services/library/identicalFiles'
import { ask } from '../decision'
import type { Library } from './library'
import type { LocalLibrary } from './localLibrary'

export class MusicCare {
  private task?: AbortController
  close() {
    this.task?.abort()
  }
  async command(c: MusicCareCommand, lib: Library, local: LocalLibrary, refresh: () => void) {
    const list = lib.s.lists.find((l) => l.id === 'local')
    if (!list) return ''
    const tr = (zh: string, en: string) => (lib.s.prefs.language === 'en' ? en : zh)
    if (c.action === 'cancel') {
      this.close()
      return ''
    }
    if (c.action === 'ignored') return JSON.stringify([...lib.excludedMusic])
    if (c.action === 'unignore') {
      for (const id of c.items) lib.excludedMusic.delete(id)
      local.sync()
      refresh()
      return tr('已取消忽略，可复扫目录重新收录', 'Exclusion removed. Rescan to import again.')
    }
    const ids = new Set(list.ids)
    if (c.action === 'compare') {
      this.close()
      const task = (this.task = new AbortController())
      const revision = lib.tracksRevision
      try {
        const rows = [...ids].map((id) => lib.data[id]).filter((t) => t?.path)
        const result = await identicalFiles(rows, task.signal)
        if (task.signal.aborted || lib.tracksRevision !== revision || !lib.s.lists.includes(list)) return ''
        return JSON.stringify(result)
      } catch {
        return ''
      } finally {
        if (this.task === task) this.task = undefined
      }
    }
    if (!('items' in c)) return ''
    const selected = new Set(c.items.filter((id) => ids.has(id) && lib.data[id]?.path))
    if (!selected.size) return tr('未选择本地曲目', 'Select local files')
    if (c.action === 'group') {
      const changed = tr('所选曲目或分组已变化，请重新打开资料。', 'Tracks or groups changed. Reopen track details.')
      const { by, target, name } = c
      const rows = [...selected].map(id => lib.data[id])
      if (selected.size !== new Set(c.items).size || rows.some(t => t.video || !t.path || t.source)) return changed
      const existing = target
        ? [...ids].map(id => lib.data[id]).filter(t => t?.path && !t.video && !t.source && t.libraryGroup?.[by]?.id === target)
        : []
      if (target && !existing.length) return changed
      const rename = target && name
      if (rename && rows.some(t => t.libraryGroup?.[by]?.id !== target)) return changed
      const affected = rename ? existing : rows
      const group = name ? { id: target ?? randomUUID(), name } : existing[0]?.libraryGroup?.[by]
      const previous = affected.map(t => t.libraryGroup)
      const revision = lib.tracksRevision
      const original = list.ids
      const answer = await ask({
        kind: 'edit',
        title: rename ? tr('重命名整个分组？', 'Rename this entire group?') :
          group ? tr('修改曲目归属？', 'Change group membership?') : tr('恢复按标签分组？', 'Restore tag-based grouping?'),
        description: (by === 'artist' ? tr('主歌手', 'Primary artist') : tr('专辑', 'Album')) +
          (group ? ' · ' + group.name : '') + ' · ' + affected.length +
          tr(' 首。仅修改曲库分组，不改写文件、原始署名或歌单。', ' tracks. Files, original credits and playlists stay unchanged.'),
        items: affected.slice(0, 12).map(t => ({ title: t.title, detail: t.artist })),
        confirm: tr('应用', 'Apply')
      })
      if (answer !== 'confirm') return ''
      if (revision !== lib.tracksRevision || list.ids !== original || !lib.s.lists.includes(list) ||
        affected.some((t, i) => lib.data[t.id] !== t || previous[i] !== t.libraryGroup)) return changed
      const publish = () => {
        for (const t of affected) {
          lib.s.tracks[t.id] = publicInfo(t)
          trackChanged(lib.s, t.id)
        }
        lib.tracksRevision++
        refresh()
      }
      for (const t of affected) {
        const next = { ...t.libraryGroup }
        if (group) next[by] = group
        else delete next[by]
        if (next.album || next.artist) t.libraryGroup = next
        else delete t.libraryGroup
      }
      try {
        lib.save()
      } catch {
        affected.forEach((t, i) => {
          if (previous[i]) t.libraryGroup = previous[i]
          else delete t.libraryGroup
        })
        return tr('分组保存失败，已保留原分组。', 'Could not save. Original groups kept.')
      }
      publish()
      return tr('已更新分组 · ', 'Grouping updated · ') + affected.length
    }
    if (c.action === 'fill' || c.action === 'restore')
      return local.fill.request(c.action === 'restore', selected, c.fields)
    if (c.action === 'ignore') {
      const before = list.ids
      const rows = [...selected].map((id) => lib.data[id])
      const decision = await ask({
        kind: 'playlist',
        title: tr('移除并忽略所选文件？', 'Remove and ignore selected files?'),
        description: tr(
          '仅从本地音乐移除，并在目录扫描时跳过。原文件和其他歌单保留，可在曲库维护中取消忽略。',
          'Skip these files during folder scans. Other playlists and files remain. Undo the exclusion in Library care.'
        ),
        items: rows.map((t) => ({ title: t.title, detail: t.filename })),
        confirm: tr('移除并忽略', 'Remove and ignore')
      })
      if (
        decision !== 'confirm' ||
        !lib.s.lists.includes(list) ||
        before !== list.ids ||
        rows.some((t) => lib.data[t.id] !== t)
      )
        return ''
      for (const t of rows) lib.excludedMusic.set(t.id, t.filename || t.title)
      list.ids = list.ids.filter((id) => !selected.has(id))
      local.sync()
      refresh()
    }
    return ''
  }
}
