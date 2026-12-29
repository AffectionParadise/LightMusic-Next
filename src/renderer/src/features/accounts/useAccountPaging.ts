import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { PersonalFeed } from '../../../../shared/sourceAccounts'
import type { Loaded } from './pages'
import type { AccountVisit } from './accountVisit'

export type Page = {
  feed: PersonalFeed
  page: number
  list?: string
  variant?: string
  variants?: Loaded['variants']
}

type Paging = {
  requests: AccountVisit
  view: RefObject<HTMLDivElement | null>
  route?: Page
  data?: Loaded
  load: (feed: PersonalFeed, page: number, list?: string) => void
  short: boolean
  blocked: boolean
  obscured: boolean
  seeking?: boolean
}

export function useAccountPaging({ requests, view, route, data, load, short, blocked, obscured, seeking }: Paging) {
  const sentinel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!route || blocked || !data?.more) return
    const next = requests.nextPage(() => load(route.feed, route.page + 1, route.list))
    // 连续播放和查找首个可播放条目时，允许不滚动就继续加载。
    if (requests.continuation || seeking) {
      const timer = setTimeout(next, 200)
      return () => clearTimeout(timer)
    }
    const root = view.current, end = sentinel.current
    if (obscured || !root || !end) return
    let watching = true
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          watching &&
          entries.some((e) => e.isIntersecting) &&
          root.getClientRects().length &&
          !root.closest('[inert]')
        )
          next()
      },
      { root, rootMargin: '0px 0px ' + Math.round(root.clientHeight * 1.7) + 'px 0px' }
    )
    observer.observe(end)
    return () => {
      watching = false
      observer.disconnect()
    }
  }, [requests, view, route, data, blocked, obscured, seeking, short])
  return sentinel
}
