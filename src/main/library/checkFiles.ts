import { ask } from '../decision'
import { type BrowserWindow, dialog } from 'electron'
import fs from 'node:fs'
import { active } from '../../shared/model'
import { fingerprint, relocationCandidates } from '../../services/library/fileMatch'
import { audit } from '../audit'
import { trackChanged, publishTrack } from '../../core/queueTransfer'
import type { QueueEdits } from '../../core/queueEdits'
import { type Library, publicInfo } from './library'
import { trackKey } from '../../core/favorites'
import { scan } from '../playback/localConversion'

export async function checkFiles(
  lib: Library,
  main: BrowserWindow,
  listId: string | undefined,
  cache: string,
  queueEdits: Pick<QueueEdits, 'replaceId'>,
  refresh: () => void,
  select: (key: string, play: boolean, time: number) => void
) {
  const s = lib.s
  const en = s.prefs.language === 'en'
  const list =
    listId === 'history'
      ? { ids: [...lib.historyBook.trackIds(true)] }
      : s.lists.find((l) => l.id === (listId || 'local'))
  if (!list) return en ? 'Playlist unavailable' : '歌单不可用'
  const items = [...new Set(list.ids)].map((id) => lib.data[id]).filter((t) => t?.path)
  if (!items.length) return en ? 'No local files to check' : '歌单中没有可检查的本地文件'
  const bad = await audit(items)
  for (const t of items) if (lib.data[t.id] === t) publishTrack(s, publicInfo(t))
  refresh()
  if (!bad.length) return en ? 'All files are accessible' : '所有本地文件均可访问'
  const canRelink = items.some((t) => t.missing && t.fingerprint && !t.remote)
  const result = await ask({
    kind: 'warning',
    title: en ? bad.length + ' files are unavailable' : bad.length + ' 个文件无法访问',
    description: en ? 'The library entries are kept.' : '曲库中仍保留这些记录。',
    items: bad.map((title) => ({ title })),
    confirm: canRelink ? (en ? 'Find moved files' : '重新关联文件') : undefined
  })
  if (!canRelink || result !== 'confirm') return ''
  const { filePaths } = await dialog.showOpenDialog(main, { properties: ['openDirectory'] })
  if (!filePaths[0]) return ''
  const scanned = await scan(filePaths, { ...s.prefs, recursive: true, minimum: 0 }, cache)
  const candidates = relocationCandidates(items, scanned).filter(
    ({ to }) => !lib.data[to.id] && !lib.excludedMusic.has(to.id)
  )
  if (!candidates.length) return en ? 'No unambiguous matches' : '没有唯一匹配的文件'
  let changed = 0
  for (let offset = 0; offset < candidates.length; offset += 20) {
    const pairs = candidates.slice(offset, offset + 20)
    const decision = await ask({
      kind: 'link',
      title:
        (en ? 'Relink matching files?' : '重新关联匹配的文件？') +
        ' ' +
        (offset + 1) +
        '–' +
        (offset + pairs.length) +
        ' / ' +
        candidates.length,
      description: en
        ? 'Review each sampled match. Only library paths will change.'
        : '请核对抽样匹配的原路径和新路径。仅更新曲库记录。',
      items: pairs.map(({ from, to }) => ({ title: from.path!, detail: '→ ' + to.path })),
      confirm: en ? 'Relink' : '确认关联'
    })
    if (decision !== 'confirm') break
    for (const { from, to } of pairs) {
      const check = await fingerprint(to.path!).catch(() => undefined)
      if (
        !check ||
        check.sample !== from.fingerprint?.sample ||
        fs.existsSync(from.path!) ||
        lib.data[from.id] !== from ||
        lib.data[to.id] ||
        !from.missing
      )
        continue
      const replace = (id: string) => (id === from.id ? to.id : id)
      to.addedAt = from.addedAt
      to.localMatch = from.localMatch
      to.playbackNotes = from.playbackNotes
      to.chapters = from.chapters ?? to.chapters
      const rules = lib.readings.get(from.id)
      if (rules) {
        lib.readings.set(to.id, rules)
        lib.readings.delete(from.id)
      }
      lib.add([to])
      for (const entry of s.lists) entry.ids = entry.ids.map(replace)
      if (s.favoriteMeta?.[trackKey(from.id)]) {
        s.favoriteMeta[trackKey(to.id)] = s.favoriteMeta[trackKey(from.id)]
        delete s.favoriteMeta[trackKey(from.id)]
      }
      s.history = s.history.map(replace)
      lib.listening.relink(from.id, to.id)
      lib.historyBook.relink(from.id, to.id)
      s.queue = s.queue.map((entry) => ({ ...entry, id: replace(entry.id) }))
      queueEdits.replaceId(replace)
      delete lib.data[from.id]
      delete s.tracks[from.id]
      trackChanged(s, from.id)
      if (active(s)?.id === to.id) select(s.current, false, s.time)
      changed++
    }
    refresh()
  }
  return en ? 'Relinked ' + changed + ' files' : '已重新关联 ' + changed + ' 个文件'
}
