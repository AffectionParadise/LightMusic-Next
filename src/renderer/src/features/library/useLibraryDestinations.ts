import { useLayoutEffect, useRef, type RefObject } from 'react'
import { active } from '../../../../shared/model'
import { trackKey } from '../../../../core/favorites'
import type { Shared } from '../../lib/appContract'
import type { useAccountNavigation } from '../accounts/AccountNavigation'
import type { QueueContext } from '../player/Queue'
import type { useFavorites } from './Favorites'
import type { LibrarySearch } from './useLibrarySearch'
import type { Guide } from './useQuickStart'

export type LibraryRequest = { page: string; queueContext?:QueueContext; favoriteKey?:string; guide?: boolean; query?: string; kind?: string; source?: string }

type Destinations = Pick<Shared, 's' | 'en'> & {
  page: string
  pageRequest?: LibraryRequest
  change: (page: string) => void
  covered: boolean
  personal: Pick<ReturnType<typeof useAccountNavigation>, 'navigation' | 'close'>
  accountNotice: (message: string, failed: boolean) => void
  lookup: Pick<LibrarySearch, 'kind' | 'changeKind' | 'startQuery'>
  fav: Pick<ReturnType<typeof useFavorites>, 'entry'>
  guide: Pick<Guide, 'task'>
  find: (text: string) => void
  scroll: RefObject<HTMLElement | null>
  input: RefObject<HTMLInputElement | null>
  sidebar: RefObject<HTMLElement | null>
}

export function useLibraryDestinations({
  page, pageRequest, change, covered, personal, accountNotice, s, en, lookup, fav, guide,
  find, scroll, input, sidebar
}: Destinations) {
  const { kind, changeKind } = lookup
  const cn = (a: string, b: string) => (en ? b : a)
  const pending = useRef<number | undefined>(undefined)
  function cancelFocus() {
    if (pending.current !== undefined) cancelAnimationFrame(pending.current)
    pending.current = undefined
  }
  useLayoutEffect(() => {
    if (covered) cancelFocus()
  }, [covered])
  useLayoutEffect(() => cancelFocus, [])
  function focusPage(destination: string) {
    cancelFocus()
    const frame = requestAnimationFrame(() => {
      if (pending.current !== frame) return
      pending.current = undefined
      const target = destination === 'search' ? input.current : scroll.current?.querySelector<HTMLElement>('[data-row]')
      const nav = sidebar.current?.querySelector<HTMLElement>('[aria-current="page"]')
      const focus = target ?? nav
      focus?.focus()
    })
    pending.current = frame
  }
  function openLibraryPage(id: string) {
    if (id === 'find-user') {
      change('search')
      changeKind('user')
      focusPage('search')
    } else {
      // 跨页保留用户搜索分类，离开再返回时仍区分侧栏的两个入口。
      if (id === 'search' && kind === 'user' && s.prefs.userTabEnabled) changeKind('music')
      change(id)
    }
  }
  function visitFavorite(destination: string, mode?: string, term?: string) {
    if (destination === 'search' && mode === 'rank' && !term) return change('discover:rank')
    change(destination)
    if (destination !== 'search') return
    // 收藏跳转和外部请求共用分类支持的音源，避免将歌曲专用来源传给专辑或歌手搜索。
    lookup.startQuery(mode || 'music', undefined, term)
    focusPage('search')
  }
  // 列表筛选与在线搜索共用引用，旧输入框可能尚未卸载。先提交目标再聚焦。
  const lastRequest = useRef(pageRequest)
  useLayoutEffect(() => {
    if (!pageRequest || lastRequest.current === pageRequest) return
    cancelFocus()
    if (pageRequest.page === 'account') {
      lastRequest.current = pageRequest
      const target = personal.navigation.accounts.find(a => a.source === pageRequest.source && String(a.revision) === pageRequest.query)
      if (target) {
        const preview = pageRequest.kind === 'sync' && target.sync
        personal.navigation.visit(target, preview ? 1 : 0, preview ? 'likes' : undefined, preview)
      } else accountNotice(cn('账号已变化，请重新选择', 'Account changed. Select it again.'), true)
      return
    }
    personal.close()
    lastRequest.current = pageRequest
    const destination = pageRequest.page
    if (!pageRequest.guide || destination !== page) change(destination)
    if (destination==='liked'&&(pageRequest.guide||pageRequest.favoriteKey)) {
      find('')
      const id=pageRequest.guide&&(guide.task.target||active(s)?.id)
      fav.entry(pageRequest.favoriteKey||(id?trackKey(id):undefined),pageRequest.guide)
      return
    }
    if (destination === 'local' && pageRequest.query) find(pageRequest.query)
    if (destination === 'queue' || (pageRequest.guide && guide.task.target && destination !== 'search')) return
    if (destination === 'search') lookup.startQuery(pageRequest.kind || 'music', pageRequest.source, pageRequest.query)
    focusPage(destination)
  }, [pageRequest])
  return { openLibraryPage, visitFavorite, cancelFocus }
}
