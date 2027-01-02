import { randomUUID } from 'node:crypto'
import {
  favoriteKeys,
  favoriteIds,
  trackKey,
  resourceKey,
  restorePositions,
  songIds,
  type FavoriteCommand,
  type FavoriteMeta
} from '../../core/favorites'
import type { Entity, State } from '../../shared/model'
import { ask } from '../decision'
import type { Library } from './library'

type Removed<T> = { item: T; index: number }
type Change = {
  token: number
  tracks: Removed<string>[]
  resources: Removed<Entity>[]
  meta: FavoriteMeta
}
const equal = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i])
const trackSlot = (id: string) => id

// 仅主进程可依据已核验的云端列表指定前一首。时间取同一轮连续导入的首次确认时间。
export type FavoritePlacement = { after: ReadonlyMap<string, string>; at: number }

function insertTracks(existing: Set<string>, added: string[], after?: ReadonlyMap<string, string>) {
  if (!after?.size) return { ids: [...added, ...existing] }
  const old = [...existing]
  const positions = new Map(old.map((id, i) => [id, i + 1]))
  const ids: string[] = []
  const slots: number[] = []
  let cursor = 0
  for (const id of added) {
    // 已有收藏可能经过手动排序。只向前读取旧列表，两个列表内部的相对顺序均不改变。
    const anchor = after.get(id)
    const end = anchor ? positions.get(anchor) ?? 0 : 0
    while (cursor < end) ids.push(old[cursor++])
    slots.push(cursor)
    ids.push(id)
  }
  return { ids: ids.concat(old.slice(cursor)), slots }
}

// 倒推每次移除前的下标。重新收藏的项已获得新位置，不能再占用原来的空位。
function shiftUndo<T>(layers: Removed<T>[][], added: Set<string>, key: (item: T) => string, slots?: number[]) {
  let moved: number[] = []
  for (const layer of layers.reverse()) {
    const before: number[] = []
    let cursor = 0, inserted = 0
    for (const [i, row] of layer.entries()) {
      // 续批插入点按旧列表下标递增。只平移位于插入点之后的空位，并把插入点换算到上一层。
      if (slots) {
        while (inserted < slots.length && slots[inserted] <= row.index - i) slots[inserted++] += i
      }
      // 较晚移除的项在这一层仍存在，换算位置时要跳过前面 i 个原始空位。
      while (cursor < moved.length && moved[cursor] + i < row.index) before.push(moved[cursor++] + i)
      if (added.has(key(row.item))) before.push(row.index)
      else row.index += (slots ? inserted : added.size) - before.length
    }
    if (slots) {
      while (inserted < slots.length) slots[inserted++] += layer.length
    }
    while (cursor < moved.length) before.push(moved[cursor++] + layer.length)
    moved = before
  }
}

// 被移除的记录仅由主进程保留，路径和元数据不由渲染端提供。
export class Favorites {
  private serial = 0
  private changes: Change[] = []
  private timer?: ReturnType<typeof setTimeout>
  private get s() {
    return this.lib.s
  }
  private get list() {
    return this.s.lists.find((l) => l.id === 'liked')!
  }
  private get en() {
    return this.s.prefs.language === 'en'
  }
  private get stale() {
    return this.en ? 'Favorites changed. Try again.' : '收藏已变化，请重新核对'
  }
  constructor(
    private lib: Pick<Library, 's' | 'save' | 'listening'>,
    private redraw: () => void
  ) {}
  reset() {
    clearTimeout(this.timer)
    this.changes = []
    delete this.s.favoriteNotice
    delete this.s.favoriteReplay
  }
  private expire(id: number, ms = 8000) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      if (this.s.favoriteNotice?.id !== id) return
      this.changes = []
      delete this.s.favoriteNotice
      this.redraw()
    }, ms)
    this.timer.unref()
  }
  private notify(message: string, key?: string, error = false) {
    const id = ++this.serial
    const undo = this.changes.at(-1)?.token
    this.s.favoriteNotice = { id, message, key, error, undo }
    this.expire(id, undo || error ? 8000 : 3500)
    this.redraw()
    return ''
  }
  // 每次编辑原子替换数组，写入失败仅回滚相关字段。
  private commit(next: Partial<Pick<State, 'lists' | 'favoriteMeta' | 'favoriteViews' | 'favorites'>>) {
    const s = this.s
    const before = {
      lists: s.lists,
      favoriteMeta: s.favoriteMeta,
      favoriteViews: s.favoriteViews,
      favorites: s.favorites
    }
    Object.assign(s, next)
    try {
      this.lib.save()
      return true
    } catch {
      Object.assign(s, before)
      this.notify(this.en ? 'Favorites not saved. Try again.' : '收藏未保存，请重试', undefined, true)
      return false
    }
  }
  private lists(ids: string[]) {
    return this.s.lists.map((l) => (l.id === 'liked' ? { ...l, ids } : l))
  }
  private name(key: string) {
    return key.startsWith('t:')
      ? this.s.tracks[key.slice(2)]?.title
      : this.s.favorites.find((e) => resourceKey(e) === key)?.name
  }
  setTracks(ids: string[], value?: boolean, placement?: FavoritePlacement) {
    const existing = new Set(this.list.ids)
    const distinct = [...new Set(ids.filter((id) => Object.hasOwn(this.s.tracks, id)))]
    if (!distinct.length) return ''
    if (!(value ?? !distinct.every((id) => existing.has(id)))) return this.remove(distinct.map(trackKey))
    const added = distinct.filter((id) => !existing.has(id))
    if (!added.length) return ''
    const meta = { ...this.s.favoriteMeta }
    const at = placement?.at ?? Date.now()
    for (const id of added) meta[trackKey(id)] = { at }
    const merged = insertTracks(existing, added, placement?.after)
    if (!this.commit({ lists: this.lists(merged.ids), favoriteMeta: meta })) return ''
    if (this.changes.length) this.retireRestored(new Set(added.map(trackKey)), 'tracks', merged.slots)
    const first = trackKey(added[0])
    const title = this.name(first)
    return this.notify(
      added.length === 1
        ? this.en
          ? 'Saved · ' + title
          : '已收藏《' + title + '》'
        : (this.en ? 'Added to Favorites · ' : '新增收藏 · ') + added.length,
      first
    )
  }
  setEntity(item: Entity, value?: boolean) {
    const key = resourceKey(item)
    const saved = this.s.favorites.some((e) => resourceKey(e) === key)
    if ((value ?? !saved) === saved) return ''
    if (saved) return this.remove([key])
    if (
      !this.commit({
        favorites: [item, ...this.s.favorites],
        favoriteMeta: { ...this.s.favoriteMeta, [key]: { at: Date.now() } }
      })
    )
      return ''
    if (this.changes.length) this.retireRestored(new Set([key]), 'resources')
    const message =
      item.kind === 'playlist'
        ? this.en
          ? 'Playlist saved. Contents follow the source.'
          : '已收藏歌单入口，内容随来源更新'
        : this.en
          ? 'Saved · ' + item.name
          : '已收藏《' + item.name + '》'
    return this.notify(message, key)
  }
  async remove(keys: string[], clear = false) {
    const s = this.s
    const existing = favoriteKeys(s)
    const selected = new Set(keys.filter((key) => existing.has(key)))
    if (!selected.size) return ''
    const original = this.list.ids.slice()
    const entities = s.favorites.map(resourceKey)
    const songs = songIds(original, s.tracks)
    const videos = original.length - songs.length
    const count = selected.size
    const name = this.name(selected.values().next().value!)
    if (clear || count > 1) {
      const label = clear
        ? this.en
          ? 'Remove all ' + count + ' favorite songs?'
          : '取消收藏全部 ' + count + ' 首歌曲？'
        : this.en
          ? 'Remove ' + count + ' selected favorites?'
          : '取消收藏选中的 ' + count + ' 项？'
      const keep = clear
        ? this.en
          ? 'Keep ' + videos + ' videos and ' + entities.length + ' other favorites. '
          : '保留 ' + videos + ' 个 MV 和 ' + entities.length + ' 项其他收藏。'
        : ''
      const answer = await ask({
        kind: 'playlist',
        title: label,
        danger: true,
        description:
          keep +
          (this.en
            ? 'Music files, other playlists and the playback queue are kept.'
            : '音乐文件、其他歌单和播放队列不受影响。'),
        confirm: this.en ? 'Remove ' + count : '取消收藏 ' + count + (clear ? ' 首' : ' 项')
      })
      if (answer !== 'confirm') return ''
      if (
        !equal(original, this.list.ids) ||
        !equal(entities, s.favorites.map(resourceKey)) ||
        !equal(songs, songIds(this.list.ids, s.tracks))
      )
        return this.stale
    }
    const change: Change = { token: ++this.serial, tracks: [], resources: [], meta: {} }
    const meta = { ...s.favoriteMeta }
    for (const key of selected) {
      if (meta[key]) change.meta[key] = meta[key]
      delete meta[key]
    }
    const ids = original.filter((item, index) => {
      if (!selected.has(trackKey(item))) return true
      change.tracks.push({ item, index })
      return false
    })
    const favorites = s.favorites.filter((item, index) => {
      if (!selected.has(resourceKey(item))) return true
      change.resources.push({ item, index })
      return false
    })
    if (!this.commit({ lists: this.lists(ids), favorites, favoriteMeta: meta })) return ''
    this.changes.push(change)
    return this.notify(
      count === 1
        ? this.en
          ? 'Removed · ' + name
          : '已取消收藏《' + name + '》'
        : this.en
          ? 'Removed from Favorites · ' + count
          : '已取消收藏 ' + count + ' 项'
    )
  }
  private retireRestored(keys: Set<string>, kind: 'tracks' | 'resources', slots?: number[]) {
    if (kind === 'tracks') shiftUndo(this.changes.map((change) => change.tracks), keys, trackKey, slots)
    else shiftUndo(this.changes.map((change) => change.resources), keys, resourceKey)
    this.changes = this.changes.filter((change) => {
      change.tracks = change.tracks.filter((r) => !keys.has(trackKey(r.item)))
      change.resources = change.resources.filter((r) => !keys.has(resourceKey(r.item)))
      for (const key of Object.keys(change.meta)) if (keys.has(key)) delete change.meta[key]
      return change.tracks.length > 0 || change.resources.length > 0
    })
  }
  private undo() {
    const last = this.changes.at(-1)
    if (!last) return ''
    const existing = favoriteKeys(this.s)
    const ids = restorePositions(
      this.list.ids,
      last.tracks.filter((r) => Object.hasOwn(this.s.tracks, r.item)),
      trackSlot
    )
    const favorites = restorePositions(this.s.favorites, last.resources, resourceKey)
    const meta = { ...this.s.favoriteMeta }
    const restored = new Set([...ids.map(trackKey), ...favorites.map(resourceKey)])
    for (const [key, item] of Object.entries(last.meta))
      if (!existing.has(key) && restored.has(key)) meta[key] = item
    const added = restored.size - existing.size
    if (added && !this.commit({ lists: this.lists(ids), favorites, favoriteMeta: meta })) return ''
    this.changes.pop()
    return this.notify(
      added
        ? this.en
          ? 'Restored · ' + added
          : '已恢复 ' + added + ' 项收藏'
        : this.en
          ? 'No favorites to restore'
          : '没有可恢复的收藏'
    )
  }
  act(c: FavoriteCommand) {
    const s = this.s
    switch (c.type) {
      case 'favoriteRemove':
        return this.remove(c.keys)
      case 'favoriteUndo': {
        if (!c.id || c.id !== s.favoriteNotice?.undo) return ''
        if (c.hold === undefined) return this.undo()
        if (c.hold) clearTimeout(this.timer)
        else this.expire(s.favoriteNotice.id)
        return ''
      }
      case 'favoritePin': {
        if (!favoriteKeys(s).has(c.key)) return this.stale
        const meta = { ...s.favoriteMeta }
        meta[c.key] = { ...meta[c.key], pinned: c.value }
        if (!this.commit({ favoriteMeta: meta })) return ''
        this.redraw()
        return ''
      }
      case 'favoriteSort': {
        if (this.commit({ favoriteViews: { ...s.favoriteViews, [c.kind]: c.sort } })) this.redraw()
        return ''
      }
      case 'favoriteReplay': {
        s.favoriteReplay = {
          ids:
            s.prefs.historyLimit &&
            s.prefs.historyEnabled &&
            !s.prefs.historyPrivate &&
            !s.privateSession &&
            s.prefs.historyReports
              ? this.lib.listening.olderThan(favoriteIds(s), 30)
              : [],
          revision: s.historyRevision
        }
        this.redraw()
        return ''
      }
      case 'favoriteOrder': {
        const songs = songIds(this.list.ids, s.tracks)
        const wanted = new Set(songs)
        if (
          !equal(c.snapshot, this.list.ids) ||
          songs.length !== c.items.length ||
          new Set(c.items).size !== wanted.size ||
          c.items.some((id) => !wanted.has(id))
        )
          return this.stale
        let i = 0
        const ids = this.list.ids.map((id) => (wanted.has(id) ? c.items[i++] : id))
        if (this.commit({ lists: this.lists(ids), favoriteViews: { ...s.favoriteViews, song: 'manual' } }))
          return this.notify(this.en ? 'Manual order saved' : '已保存为手动顺序')
        return ''
      }
      case 'favoriteCopy': {
        const target = s.lists.find((l) => l.id === c.target && l.id !== 'liked' && l.id !== 'local')
        if (!target && !c.name) return this.stale
        const liked = new Set(songIds(this.list.ids, s.tracks))
        const seen = new Set(target?.ids)
        const added: string[] = []
        let skipped = 0
        for (const id of c.items) {
          if (!liked.has(id)) {
            skipped++
            continue
          }
          if (!seen.has(id)) {
            seen.add(id)
            added.push(id)
          }
        }
        if (added.length) {
          const lists = target
            ? s.lists.map((l) => (l === target ? { ...l, ids: [...l.ids, ...added] } : l))
            : [...s.lists, { id: randomUUID(), kind: 'local' as const, title: c.name!, ids: added }]
          if (!this.commit({ lists })) return ''
        }
        const dup = c.items.length - added.length - skipped
        return this.notify(
          this.en
            ? 'Added ' + added.length + ' · Duplicates ' + dup + ' · Skipped ' + skipped
            : '已加入 ' + added.length + ' 首 · 重复 ' + dup + ' 首 · 跳过 ' + skipped + ' 首'
        )
      }
    }
  }
}
