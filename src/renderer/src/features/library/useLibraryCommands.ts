import type { LibraryControls, ListControls } from '../../ui/listControls'
import { blockedShortcut, compositionKey, editingShortcut } from '../../../../shared/keys'
import { listPrimary } from '../../ui/listKeys'
import { useEffect, useEffectEvent, useImperativeHandle, type Ref } from 'react'
import type { Shared } from '../../lib/appContract'
import type { useFavorites } from './Favorites'
import type { LibraryRows } from './useLibraryRows'
import type { LibrarySearch } from './useLibrarySearch'

type Options = Pick<Shared, 'send'> & {
  controls?: Ref<LibraryControls | undefined>
  queueApi: React.RefObject<ListControls | null>
  input: React.RefObject<HTMLInputElement | null>
  scroll: React.RefObject<HTMLDivElement | null>
  rows: LibraryRows
  lookup: LibrarySearch
  fav: ReturnType<typeof useFavorites>
  list?: Shared['s']['lists'][number]
  title?: string
  page: string
  isolated: boolean
  guidePage: string
  browsing: boolean
  inResult: boolean
  returnToMatches: () => void
  filter: string
  find: (text: string) => void
}

export function useLibraryCommands({
  controls,
  queueApi,
  input,
  scroll,
  rows,
  lookup,
  fav,
  send,
  list,
  title,
  page,
  isolated,
  guidePage,
  browsing,
  inResult,
  returnToMatches,
  filter,
  find
}: Options) {
  const {
    tracks,
    chosen,
    menu,
    context,
    choose,
    ids,
    scoped,
    selectAll,
    invert,
    clearSelection,
    action,
    editList,
    available
  } = rows
  const { catalogue, kind, report, message, condense, backToSearch } = lookup
  const online = page === 'search'
  const showingDetail = online && !!catalogue
  const queue = page === 'queue'
  const canClearFavorites = fav.on && !menu && !chosen.length && (fav.term || fav.mode !== 'normal')

  // 键盘和命令面板使用本次渲染的可见行。不要在筛选或选中变化时反复订阅全局按键。
  const handleKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || compositionKey(e)) return
    const primary = listPrimary(e)
    const focusSearch = primary && e.key.toLowerCase() === 'f'
    // 滚动收起标题时，其查询框可能仍有焦点。
    const inQuery = focusSearch && e.target === input.current
    const back =
      inResult &&
      !menu &&
      !chosen.length &&
      ((e.altKey && e.key === 'ArrowLeft') || (e.key === 'Escape' && !filter))
    if (!back && e.key !== 'Escape' && (blockedShortcut(e) || (!inQuery && editingShortcut(e)))) return
    if (
      queue ||
      isolated ||
      document.querySelector('.popup-layer:not([inert]) > .backdrop,.popup-menu,dialog:modal') ||
      document.querySelector('.library-wrap[hidden]')
    )
      return
    if (back && !showingDetail) {
      e.preventDefault()
      returnToMatches()
      return
    }
    if (focusSearch && !showingDetail && input.current) {
      e.preventDefault()
      if (online) condense(false)
      input.current.focus()
      input.current.select()
      // 再次聚焦活动输入框不会自动将它从结果区滚回。
      const field = online ? input.current.form : input.current.closest('.filter')
      field?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (page === 'downloads' || (online && kind !== 'music') || browsing) return
    if (
      fav.on &&
      e.key === 'Escape' &&
      !menu &&
      !chosen.length &&
      !document.querySelector('.favorites-page .entity-detail')
    ) {
      if (canClearFavorites) {
        e.preventDefault()
        fav.search('')
        input.current?.focus()
      }
      return
    }
    if (!guidePage || showingDetail) return
    if (online && (report || message) && e.altKey && e.key === 'ArrowLeft') {
      e.preventDefault()
      backToSearch()
      return
    }
    if (e.key === 'Escape') {
      if (menu) context(null)
      else if (chosen.length) clearSelection()
      else find('')
    }
    if (e.target instanceof HTMLInputElement) return
    if (primary && e.key.toLowerCase() === 'i') {
      e.preventDefault()
      if (!e.repeat) invert()
    }
    if (primary && e.key.toLowerCase() === 'a') {
      e.preventDefault()
      selectAll()
    }
  })
  useEffect(() => {
    const handler = (event: KeyboardEvent) => handleKey(event)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useImperativeHandle(controls, (): LibraryControls | undefined => {
    if (isolated) return
    if (queue) return queueApi.current ?? undefined
    if (browsing || !guidePage) return
    return {
      count: tracks.length,
      selected: ids.length,
      filter(text) {
        if (fav.on) return fav.search(text)
        choose([])
        find(text)
        scroll.current?.scrollTo(0, 0)
      },
      selectAll,
      invert,
      clear: clearSelection,
      play: () => {
        const playable = rows.playable()
        if (playable.length) send({ type: 'play', ids: playable })
      },
      append: () => action('append'),
      insert: () => action('insert'),
      like: () => action('like'),
      jot: () => send({ type: 'jot', ids, origin: title?.slice(0, 180) }),
      playlist: list?.title,
      filtered: scoped,
      saveSort: () =>
        fav.on
          ? !scoped &&
            send({ type: 'favoriteOrder', items: tracks.map((r) => r.t.id), snapshot: list!.ids })
          : editList('sort'),
      remove: () => action('remove'),
      visible: (type) => {
        const playable = tracks.filter(({ t }) => available(t)).map(({ t }) => t.id)
        if (playable.length) send({ type, ids: playable })
      }
    }
  })
  return canClearFavorites
}
