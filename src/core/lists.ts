import type { List, Track } from '../shared/model'
import { songIds } from './favorites'
import { moveRows } from './queueView'
export const sorts = [
  ['name', 50, '歌曲名或文件名', 'Display name'],
  ['title', 100, '歌曲名', 'Song title'],
  ['artist', 200, '歌手', 'Artist'],
  ['album', 300, '专辑', 'Album'],
  ['filename', 400, '文件名', 'File name'],
  ['duration', 500, '时长', 'Duration'],
  ['created', 600, '创建时间', 'Created'],
  ['modified', 700, '修改时间', 'Modified'],
  ['accessed', 800, '访问时间', 'Last accessed'],
  ['bytes', 900, '文件大小', 'File size']
] as const
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
export function compareTracks(key: string, desc: boolean) {
  const field = sorts.find(([name]) => name === key)?.[0] || 'name'
  function value(t: Track) {
    switch (field) {
      case 'name':
        return t.title
      case 'title':
        return t.tagTitle ?? t.title
      case 'filename':
        return t.filename ?? t.title
      default:
        return t[field] ?? 0
    }
  }
  return (a: Track, b: Track) => {
    const x = value(a),
      y = value(b)
    return (
      (desc ? -1 : 1) *
      (typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y)))
    )
  }
}
export type ListEdit = {
  type: 'listEdit'
  id: string
  snapshot: string[]
  action: 'clear' | 'reverse' | 'dedupe' | 'remove' | 'move' | 'sort'
  source?: string
  positions?: number[]
  target?: number
}
export function editList(
  ids: string[],
  edit: ListEdit,
  tracks: Record<string, Track>,
  sort: string,
  desc: boolean
) {
  const { snapshot } = edit
  if (
    ids.length !== snapshot.length ||
    ids.some((id, i) => id !== snapshot[i] || !Object.hasOwn(tracks, id))
  )
    return
  // Source views reorder visible slots only. Removal uses original indices.
  if (edit.source !== undefined) {
    if (edit.id !== 'scratchpad' || !edit.source || !['move', 'sort'].includes(edit.action)) return
    const inSource = (id: string) => (tracks[id].source || 'local') === edit.source
    const subset = ids.filter(inSource)
    if (!subset.length) return
    const updated = editRows(subset, edit, tracks, sort, desc)
    if (!updated || updated.length !== subset.length) return
    let i = 0
    return ids.map(id => inSource(id) ? updated[i++] : id)
  }
  // Favorites share one persisted ID list, but the song tab only edits audio.
  if (edit.id === 'liked') {
    const songs = songIds(ids,tracks)
    const changed = editRows(songs, edit, tracks, sort, desc)
    return changed?.concat(ids.filter((id) => tracks[id].video))
  }
  return editRows(ids, edit, tracks, sort, desc)
}
function editRows(
  ids: string[],
  edit: ListEdit,
  tracks: Record<string, Track>,
  sort: string,
  desc: boolean
) {
  const { positions = [], target, action } = edit
  const invalid = (i: number) => !Number.isInteger(i) || i < 0 || i >= ids.length
  if (positions.some(invalid)) return
  const selected = new Set(positions)
  switch (action) {
    case 'clear':
      return []
    case 'remove':
      return ids.filter((_, i) => !selected.has(i))
    case 'move':
      if (sort || target === undefined || invalid(target)) return
      return moveRows(
        ids.map((_, i) => String(i)),
        positions.map(String),
        String(target)
      ).map((i) => ids[Number(i)])
    case 'dedupe':
      return [...new Set(ids)]
    case 'sort':
    case 'reverse': {
      const next = ids.slice()
      if (sort) {
        const compare = compareTracks(sort, desc)
        next.sort((a, b) => compare(tracks[a], tracks[b]))
      }
      return action === 'reverse' ? next.reverse() : next
    }
  }
}
export function appendUnique(ids: string[], extra: string[]) {
  const have = new Set(ids)
  return ids.concat([...new Set(extra)].filter((id) => !have.has(id)))
}

export function replaceListIds(list: List, ids: string[]) {
  list.ids = ids
  if (list.id !== 'scratchpad' || !list.jotted) return
  const keep = new Set(ids)
  list.jotted = Object.fromEntries(Object.entries(list.jotted).filter(([id]) => keep.has(id)))
}

export const scratchpadLimit = 1000
export function jotTracks(lists: List[], ids: string[], en: boolean, origin?: string, at = Date.now()) {
  const current = lists.find(list => list.id === 'scratchpad')
  const list: List = current ?? {
    id: 'scratchpad', kind: 'local', title: en ? 'Listen later' : '稍后再听', ids: []
  }
  const known = new Set(list.ids)
  const pending = [...new Set(ids)].filter(id => !known.has(id))
  const added = pending.slice(0, Math.max(0, scratchpadLimit - list.ids.length))
  const duplicate = ids.length - pending.length
  const rejected = pending.length - added.length
  if (added.length) {
    if (!current) lists.push(list)
    replaceListIds(list, list.ids.concat(added))
    const context = origin?.trim().slice(0, 180) || undefined
    list.jotted = { ...list.jotted, ...Object.fromEntries(added.map(id => [id, { at, origin: context }])) }
  }
  return { added: added.length, duplicate, rejected }
}
