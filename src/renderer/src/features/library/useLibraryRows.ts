import { listRows, useBrowsePosition, useListViewport } from '../../ui/useBrowsePosition'
import { listMemoryKey, viewId } from '../../../../core/browseMemory'
import { rowKeys, visibleRows } from '../../../../core/localMusic'
import type { ListEdit } from '../../../../core/lists'
import { useRef, useState, useEffect, useLayoutEffect, useMemo } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { MenuAnchor } from '../../ui/Popups'
import { trackHeight, visiblePlays } from '../tracks/TrackRow'
import type { VisitCredit } from '../../../../shared/trackCredits'
import { active, type Track } from '../../../../shared/model'
import { canAttemptPlayback as canPlay } from '../../../../shared/sources'
import type { Shared } from '../../lib/appContract'
import type { Guide } from './useQuickStart'
import { candidate } from '../../../../core/quickStart'
import type { useFavorites } from './Favorites'
import { favoritePlayable } from '../../../../core/favorites'
import type { MusicState } from './useMusic'
import type { LibrarySearch } from './useLibrarySearch'
import { sortedRows } from './playlistOrder'
import { visibleTrackIndices } from '../tracks/trackSelection'

type RowOptions = Pick<Shared, 's' | 'send'> & {
  list: Shared['s']['lists'][number] | undefined
  page: string
  title?: string
  filter: string
  laterSource: string
  music: MusicState
  fav: ReturnType<typeof useFavorites>
  saved: boolean
  liked: Set<string>
  guide: Guide
  guiding: boolean
  lookup: LibrarySearch
  viewport: ReturnType<typeof useListViewport>
  playingPage: () => void
  visitCredit: VisitCredit
}

export type LibraryRows = ReturnType<typeof useLibraryRows>

export function useLibraryRows({
  s, send, page, list, title, filter, laterSource, music, fav, saved, liked,
  guide, guiding, lookup, viewport, playingPage, visitCredit
}: RowOptions) {
  const local = page === 'local'
  const online = page === 'search'
  const favoriteTab = fav.tab
  const p = s.prefs
  const { scroll, bottom } = viewport
  const {
    batch, results, newSearch, catalogue, returnTo, scrollMark, condensed, condense
  } = lookup
  const anchor = useRef(0)
  const [pickedKeys, pickKeys] = useState<string[]>([])
  const [menu, context] = useState<{ i: number; anchor: MenuAnchor } | null>(null)
  const available=(t:Track)=>fav.on?favoritePlayable(t):canPlay(t)&&(page!=='local'||!t.missing)
  const scoped = !!filter || (local && music.narrowed) || (fav.on && fav.narrowed)
  const playlistRows = useMemo(() => {
    if (local || fav.on) return []
    const values = online ? results : (list?.ids ?? []).map(id => s.tracks[id])
      .filter(t => t && (page !== 'liked' || !t.video))
    const rows = values.map((t, i) => ({t, i}))
    return laterSource ? rows.filter(({ t }) => (t.source || 'local') === laterSource) : rows
  }, [local, fav.on, online, results, list, s.tracks, page, laterSource])
  const manual=useMemo(()=>fav.on?fav.sort==='manual'&&!fav.rows.some(r=>r.pinned):!p.sort,[fav.on,fav.rows,fav.sort,p.sort])
  const sortable = !fav.on && (local ? !music.rule && music.view === 'songs' : !!list)
  const tracks = useMemo(() => {
    if(fav.on)return saved?[]:fav.rows.map(row=>({t:row.track!,i:row.position}))
    if(local){
      if(music.browsing)return []
      return sortable ? sortedRows(music.filtered, p) : music.filtered
    }
    const query = filter.toLocaleLowerCase()
    const filtered = query
      ? playlistRows.filter(({ t }) => [t.title, t.artist, t.album].join(' ').toLocaleLowerCase().includes(query))
      : playlistRows
    const ordered = sortable ? sortedRows(filtered, p) : filtered
    return online && !filter ? ordered.slice(0, batch.limit) : ordered
  }, [playlistRows, batch.limit, fav.on, fav.rows, saved, local, music.filtered,
    music.browsing, sortable, p.sort, p.desc, filter, online])
  const keys = useMemo(()=>rowKeys(tracks,undefined),[tracks])
  const chosen = useMemo(()=>visibleRows(keys,pickedKeys),[keys,pickedKeys])
  const picked = useMemo(()=>new Set(chosen),[chosen])
  function choose(indices:number[]){
    pickKeys(indices.flatMap(i=>keys[i]?[keys[i]]:[]))
  }
  function openTrackMenu(i: number, at: NonNullable<typeof menu>['anchor']) {
    if (!picked.has(i)) {
      anchor.current = i
      choose([i])
    }
    context({ i, anchor: at })
  }
  const beforeRows=useRef(keys)
  useLayoutEffect(()=>{
    const old=beforeRows.current
    if(old===keys)return
    beforeRows.current=keys
    if(menu && old[menu.i]!==keys[menu.i])context(null)
    if(pickedKeys.length && old[anchor.current]!==keys[anchor.current])anchor.current=Math.max(0,keys.indexOf(old[anchor.current]))
    if(chosen.length!==pickedKeys.length)pickKeys(chosen.map(i=>keys[i]))
  },[keys,menu,chosen,pickedKeys])
  // 队列变化还会更新历史和克隆偏好，避免换曲与抽屉操作反复扫描后台曲库。
  const showPlays = useMemo(
    () => tracks.some(({ t }) => visiblePlays(t, p) != null),
    [tracks, p.showSongPlays]
  )
  // 排序、选择缺失文件和编辑仅作用于当前筛选视图。
  const canEditList = !!list && sortable && !music.browsing && !!(tracks.length || scoped)
  const hasMissing = useMemo(() => tracks.some(({ t }) => t.missing), [tracks])
  const { density } = music.layout
  const height=local&&density!=='auto'?(density==='roomy'?76:trackHeight(density==='tight')):trackHeight(p.compact)
  const v = useVirtualizer({
    count: tracks.length,
    scrollPaddingEnd: bottom,
    getScrollElement: () => scroll.current,
    estimateSize: () => height,
    overscan: 8
  })
  // 下一帧前可能连续收到按键。已挂载的相邻项立即聚焦，跨虚拟间隙只保留最后一次跳转。
  const listScope = local ? 'local.' + music.view + '.' + viewId(music.current?.key ?? '') :
    fav.on ? 'favorites.' + favoriteTab : listMemoryKey(page)
  useBrowsePosition(scroll, (list && !saved && !online && !music.browsing && keys.length && !music.searching)
    ? listScope + '.' + viewId(filter) : '', listRows(keys.length, (i) => keys[i], height))
  const pendingRow = useRef<{ from: HTMLElement; index: number; key: string } | null>(null)
  function focusPendingRow() {
    const target = pendingRow.current
    if (!target) return
    const list = scroll.current
    // 源节点卸载会使焦点落到文档主体，其他焦点变化视为用户操作并取消跳转。
    const unmounted = !target.from.isConnected && document.activeElement === document.body
    if (!list || keys[target.index] !== target.key || (!unmounted && document.activeElement !== target.from)) {
      pendingRow.current = null
      return
    }
    const row = list.querySelector<HTMLElement>('[data-row="' + target.index + '"]')
    if (row) {
      pendingRow.current = null
      row.focus({ preventScroll: true })
      list.scrollIntoView({ block: 'nearest' })
    }
  }
  useLayoutEffect(focusPendingRow)
  useEffect(() => {
    v.measure()
  }, [height, v])
  // 结果列表卸载时虚拟器保留旧偏移。仅首批挂载后重置，追加时不重置。
  useLayoutEffect(() => {
    if (!newSearch.current || !scroll.current || !online || catalogue || !results.length) return
    newSearch.current = false
    v.scrollToOffset(0)
  }, [results, online, catalogue, v])
  function clearSelection() {
    const node = scroll.current
    if (node && document.activeElement?.closest('.track-toolbar, .lookup-tools')) {
      // 焦点工具栏失去交互能力时仍保持键盘目标可见。
      const visible = v.getVirtualItems().filter(
        (item) => item.start >= node.scrollTop && item.end <= node.scrollTop + node.clientHeight
      )
      const target = visible.find((item) => chosen.includes(item.index)) ?? visible[0]
      if (target) node.querySelector<HTMLElement>('[data-row="' + target.index + '"]')?.focus({ preventScroll: true })
    }
    choose([])
  }
  function rememberRow(index: number) {
    const node = scroll.current
    const row = node?.querySelector('[data-row="' + index + '"]')
    const credit = Array.from(row?.querySelectorAll('.credit') ?? []).indexOf(document.activeElement!)
    returnTo.current = { y: node?.scrollTop || 0, index, id: tracks[index].t.id, credit, compact: condensed }
  }
  useLayoutEffect(() => {
    const saved = returnTo.current
    if (!online || catalogue || !saved || !scroll.current) return
    returnTo.current = null
    const found = tracks.findIndex(({ t }) => t.id === saved.id)
    const index = found < 0 ? saved.index : found
    const y = saved.y + (index - saved.index) * height
    scrollMark.current = y
    condense(saved.compact)
    scroll.current.scrollTop = y
    const origin = scroll.current
    const frame = requestAnimationFrame(() => {
      const node = scroll.current
      if (node !== origin) return
      node.scrollTop = y
      const row = node.querySelector<HTMLElement>('[data-row="' + index + '"]')
      const target = row?.querySelectorAll<HTMLElement>('.credit')[saved.credit] ?? row
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [online, catalogue])
  function play(i: number, doubleClick = false, bulk = false) {
    const row = tracks[i]?.t
    if(fav.on&&row&&!favoritePlayable(row)){
      if(row.missing)send({type:'checkFiles',list:'liked'})
      else if(row.source)send({type:'sourcePage',id:row.id})
      return
    }
    if (row?.source === 'LZ' && row.album === '专辑' && row.resourceId) {
      const detail = { kind: 'albumId', source: row.source, term: row.resourceId, name: row.title }
      if (online) {
        rememberRow(i)
        lookup.openCredit(detail)
      } else visitCredit(detail)
      return
    }
    if (row?.source && !canPlay(row)) {
      send({ type: 'sourcePage', id: row.id })
      return
    }
    if (guiding && guide.active && row && candidate(row)) {
      if (!guide.start(row.id)) return
      if (row.id === active(s)?.id) {
        if (!s.playing || s.error || s.deferred) send({ type: 'toggle' })
        return
      }
    }
    {
      const valid = (item: (typeof tracks)[number]) => available(item.t) || (local&&item.t===row&&!!row.missing&&canPlay(row))
      let scope = tracks
      let position = i
      if (!bulk && !p.filteredQueue && scoped && row) {
        const original = local ? music.originalRows() : fav.on
          ? fav.originalSongs().map(item=>({t:item.track!,i:item.position}))
          : playlistRows
        const ordered = sortable ? sortedRows(original, p) : original
        const index = ordered.findIndex(item=>item.i===tracks[i].i && item.t.id===row.id)
        if (index>=0) {
          scope = ordered
          position = index
        }
      }
      send({
        type: 'play',
        list: list?.id,
        origin: (local ? music.rule?.name || music.current?.name || title : title)?.slice(0,180),
        doubleClick,
        ids: scope.filter(valid).map((x) => x.t.id),
        index: scope.slice(0, position).filter(valid).length
      })
    }
    if (tracks[i]?.t.video) playingPage()
  }
  function locate(index: number) {
    if (index < 0) return
    choose([index])
    anchor.current = index
    v.scrollToIndex(index, { align: 'center' })
  }
  const selected = useMemo(()=>chosen.filter((i) => tracks[i]),[chosen,tracks]),
    ids = useMemo(()=>selected.map((i) => tracks[i].t.id),[selected,tracks]),
    allLiked = ids.length > 0 && ids.every((id) => liked.has(id))
  const editList = (action: ListEdit['action'], positions?: number[], target?: number) => {
    if (!list) return
    send({ type: 'listEdit', id: list.id, action, snapshot: list.ids, positions, target,
      source: laterSource && (action === 'move' || action === 'sort') ? laterSource : undefined })
    choose([])
    context(null)
  }
  const action = (type: 'append' | 'insert' | 'like' | 'remove' | 'addTo', target = page) => {
    if(fav.on&&(type==='insert'||type==='append')){
      const ready=ids.filter(id=>favoritePlayable(s.tracks[id]))
      if(ready.length)send({type,ids:ready})
      context(null)
      return
    }
    if(fav.on&&(type==='like'||type==='remove'||type==='addTo')){
      if(type==='addTo')send({type:'favoriteCopy',target,items:ids})
      else send({type:'like',ids,value:false})
      context(null)
      return
    }
    if (type === 'remove' && list)
      return editList(
        'remove',
        selected.map((i) => tracks[i].i)
      )
    // 多选记住的是点击顺序。仅收藏按当前筛选和排序后的行号提交，不改变点播顺序。
    const saving = type === 'like' || (type === 'addTo' && target === 'liked')
    send({
      type,
      ids: saving && selected.length > 1
        ? [...selected].sort((a, b) => a - b).map((i) => tracks[i].t.id)
        : ids,
      list: target
    })
    context(null)
    clearSelection()
  }

  const selectAll = () => choose(visibleTrackIndices(tracks.length))
  const invert = () => choose(visibleTrackIndices(tracks.length, chosen))
  const playable = () => ids.filter(id => available(s.tracks[id]))
  const canQueue = !fav.on || ids.some(id => available(s.tracks[id]))
  const likeIcon = ids.length > 1
    ? allLiked ? 'selectionUnlike' : 'selectionLike'
    : allLiked ? 'favorited' : 'favorite'

  return {
    tracks, keys, height, showPlays, hasMissing, scoped, canEditList, manual, available,
    v, anchor, pendingRow, focusPendingRow, rememberRow, locate, menu, context, openTrackMenu,
    choose, chosen, picked, selected, ids, clearSelection, selectAll, invert, allLiked,
    playable, canQueue, likeIcon, editList, action, play
  } as const
}
