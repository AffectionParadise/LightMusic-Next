import {
  Music2,
  Clapperboard,
  ListMusic,
  Disc3,
  MicVocal,
  ChartNoAxesColumn,
  Radio,
  Users,
  ListFilter
} from 'lucide-react'
import {
  type Category,
  normalizeFavorite,
  buildFavorites,
  searchFavorites,
  favoritePlayable,
  suspectDuplicates,
  orderFavorites,
  favoriteIds,
  categories,
  type FavoriteSort
} from '../../../../core/favorites'
import type { State } from '../../../../shared/model'
import { useState, useRef, useMemo } from 'react'
import type { Send } from '../../lib/appContract'

const labels = {
  song: ['歌曲', 'Songs'],
  mv: ['MV', 'Videos'],
  playlist: ['歌单', 'Playlists'],
  album: ['专辑', 'Albums'],
  artist: ['歌手', 'Artists'],
  rank: ['榜单', 'Charts'],
  radio: ['电台', 'Radio'],
  user: ['用户', 'Users'],
  all: ['全部', 'All']
}
export const icons = {
  song: Music2,
  mv: Clapperboard,
  playlist: ListMusic,
  album: Disc3,
  artist: MicVocal,
  rank: ChartNoAxesColumn,
  radio: Radio,
  user: Users,
  all: ListFilter
}
const units = {
  song: '首',
  mv: '个',
  playlist: '张',
  album: '张',
  artist: '位',
  rank: '个',
  radio: '个',
  user: '位',
  all: '项'
}
export type Scope = Category | 'all'
export const cloudCategories: Partial<Record<Scope, import('../../../../shared/sourceAccounts').PersonalFeed>> = {
  song: 'likes', mv: 'videos', playlist: 'playlists', artist: 'artists', album: 'albums', radio: 'radios'
}
type Mode = 'normal' | 'missing' | 'duplicates' | 'replay' | 'pins' | 'recent'
export const label = (k: Scope, en: boolean) => labels[k][Number(en)]
export const countText = (k: Scope, n: number, en: boolean) =>
  en ? n + ' ' + (n === 1 ? 'item' : 'items') : n + ' ' + units[k]
const getScroll = () => document.querySelector<HTMLElement>('.favorites-page .scroll')
function resetScroll(y = 0) {
  requestAnimationFrame(() => getScroll()?.scrollTo(0, y))
}

export function useFavorites(
  s: State,
  on: boolean,
  start: Category | undefined,
  filter: string,
  find: (q: string) => void,
  reset: () => void
) {
  const [tab, setTab] = useState<Category>(start ?? 'song')
  const [mixed, mix] = useState(false)
  const [mode, modeTo] = useState<Mode>('normal')
  const [limit, limitTo] = useState(60)
  const [target, point] = useState('')
  const remembered = useRef<Category | undefined>(start)
  const before = useRef<
    { tab: Category; y: number; mode: Mode; mixed: boolean; limit: number } | undefined
  >(undefined)
  const term = on ? normalizeFavorite(filter) : ''
  const all = useMemo(
    () => (on ? buildFavorites(s) : []),
    [on, s.tracks, s.lists, s.favorites, s.favoriteMeta]
  )
  const matched = useMemo(() => searchFavorites(all, term), [all, term])
  const scope: Scope = mixed ? 'all' : tab
  const counts = useMemo(() => {
    const n = new Map<Scope, number>([['all', matched.length]])
    for (const r of matched) n.set(r.kind, (n.get(r.kind) ?? 0) + 1)
    return n
  }, [matched])
  const sort = s.favoriteViews?.[tab] ?? 'manual'
  const replayAllowed =
    !!s.prefs.historyLimit &&
    s.prefs.historyEnabled &&
    !s.prefs.historyPrivate &&
    !s.privateSession &&
    s.prefs.historyReports
  const rows = useMemo(() => {
    let result = mixed ? matched : matched.filter((r) => r.kind === tab)
    if (mode === 'missing') result = result.filter((r) => !favoritePlayable(r.track))
    if (mode === 'duplicates') {
      const dup = suspectDuplicates(result)
      result = result.filter((r) => dup.has(r.key))
    }
    if (mode === 'replay') {
      const ids = new Set(
        replayAllowed && s.favoriteReplay?.revision === s.historyRevision ? s.favoriteReplay?.ids : []
      )
      result = result.filter((r) => r.track && ids.has(r.track.id))
    }
    if (mode === 'pins') result = result.filter((r) => r.pinned)
    if (mode === 'recent') return result.slice().sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    return orderFavorites(result, sort, !!term || mixed)
  }, [mixed, matched, tab, sort, mode, s.favoriteReplay, s.historyRevision, replayAllowed, term])
  const visible = useMemo(() => rows.slice(0, limit), [rows, limit])
  const narrowed = !!term || mode !== 'normal'
  function clearSelection() {
    reset()
    limitTo(60)
    point('')
  }
  function entry(key?: string, guide = false) {
    clearSelection()
    mix(false)
    modeTo('normal')
    before.current = undefined
    if (key) {
      const target = (on ? all : buildFavorites(s)).find((r) => r.key === key)
      if (target) {
        setTab(target.kind)
        point(target.key)
        limitTo(Math.max(60, target.position + 1))
        return
      }
    }
    if (guide) {
      setTab('song')
      return
    }
    if (!remembered.current) {
      const kinds = new Set<Category>(s.favorites.map((e) => e.kind))
      for (const id of favoriteIds(s)) {
        const track = s.tracks[id]
        if (track) kinds.add(track.video ? 'mv' : 'song')
        if (kinds.has('song')) break
      }
      remembered.current = categories.find((k) => kinds.has(k)) ?? 'song'
    }
    setTab(remembered.current)
  }
  function select(k: Scope) {
    clearSelection()
    mix(k === 'all')
    if (k !== 'all') {
      setTab(k)
      if (!term) remembered.current = k
    }
    modeTo('normal')
    resetScroll()
  }
  function search(q: string) {
    const next = normalizeFavorite(q)
    if (next && !term) before.current = { tab, y: getScroll()?.scrollTop || 0, mode, mixed, limit }
    clearSelection()
    find(q)
    if (next) {
      if (!term) mix(true)
      modeTo('normal')
      resetScroll()
    } else if (before.current) {
      setTab(before.current.tab)
      mix(before.current.mixed)
      modeTo(before.current.mode)
      limitTo(before.current.limit)
      resetScroll(before.current.y)
      before.current = undefined
    } else {
      mix(false)
      modeTo('normal')
      resetScroll()
    }
  }
  function show(next: Mode) {
    clearSelection()
    modeTo(next)
    mix(next === 'recent' || next === 'pins')
    resetScroll()
  }
  function changeOrder(order: FavoriteSort, send: Send) {
    clearSelection()
    send({ type: 'favoriteSort', kind: tab, sort: order })
    resetScroll()
  }
  return {
    on,
    tab,
    scope,
    term,
    all,
    originalSongs: () => orderFavorites(all.filter(r=>r.kind==='song'),sort,false),
    rows,
    matched,
    visible,
    more: () => limitTo((n) => n + 60),
    counts,
    sort,
    mode,
    narrowed,
    mixed,
    replayAllowed,
    entry,
    select,
    search,
    show,
    changeOrder,
    target,
    point
  }
}
type View = ReturnType<typeof useFavorites>
export type Props = { s: State; send: Send; en: boolean; view: View }
