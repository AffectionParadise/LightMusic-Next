import type { MusicCareCommand } from '../../shared/localLibrary'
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
