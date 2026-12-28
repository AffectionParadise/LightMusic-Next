import { useCallback, useLayoutEffect, useRef } from 'react'
import { entityKey } from '../../../../shared/model'
import type { PersonalFeed } from '../../../../shared/sourceAccounts'
import type { ArtworkMotion } from '../../lib/entityMotion'
import type { CatalogueRequest } from '../catalogue/SearchPanel'
import { useShortAccount } from './accountViewport'
import type { Section } from './sections'

export type AccountLocation = {
  covers: ArtworkMotion
  covered: boolean
  discover: (page: Omit<CatalogueRequest, 'id'>) => void
}

// 同一份账号列表可切换滚动容器。公共详情返回时仍按会话行键恢复焦点。
export function useAccountFocus(
  { covers, covered, discover }: AccountLocation,
  section: Section,
  route?: { feed: PersonalFeed }
) {
  const short = useShortAccount()
  const publicOrigin = useRef<
    { top: number; focus?: string; part?: HTMLElement; hasArt?: boolean } | undefined
  >(undefined)
  const view = useRef<HTMLDivElement>(null)
  // 跨越短窗口断点仅切换滚动容器，控件和结果保持挂载。
  const categoryAnchor = useRef<'account-tabs' | 'recommendation-choices'>(undefined)
  useLayoutEffect(() => {
    const anchor = categoryAnchor.current
    categoryAnchor.current = undefined
    if (!anchor || !short) return
    // 从更多菜单选择后标签可能变宽，确保操作栏在播放栏上方可见，焦点仍留在菜单按钮。
    view.current?.querySelector('.' + anchor)?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [route, section, short])
  const resumeOffset = useRef(0)
  const bindView = useCallback((node: HTMLDivElement) => {
    const headerHeight = () => {
      const results = node.querySelector<HTMLElement>(':scope > .account-results')
      return results
        ? results.getBoundingClientRect().top - node.getBoundingClientRect().top + node.scrollTop
        : 0
    }
    view.current = node
    if (resumeOffset.current > 0) node.scrollTop = headerHeight() + resumeOffset.current
    const active = document.activeElement
    if (active instanceof HTMLElement && node.contains(active))
      active.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    return () => {
      resumeOffset.current = Math.max(0, node.scrollTop - headerHeight())
      view.current = null
    }
  }, [])
  const heading = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  function backButton() {
    return heading.current?.closest('.account-content')?.querySelector<HTMLButtonElement>('.result-back')
  }
  useLayoutEffect(() => {
    if (covered || !publicOrigin.current) return
    const origin = publicOrigin.current
    publicOrigin.current = undefined
    if (view.current) view.current.scrollTop = origin.top
    const el = Array.from(view.current?.querySelectorAll<HTMLElement>('[data-item]') ?? []).find(
      (r) => r.dataset.item === origin.focus
    )
    const fallback = view.current?.querySelector<HTMLElement>('.account-recording button') ?? backButton()
    const target =
      origin.part?.isConnected && !origin.part.matches(':disabled') && el?.contains(origin.part)
        ? origin.part
        : el?.matches('.tile')
          ? el.querySelector('button')
          : el
    ;(target ?? fallback)?.focus({ preventScroll: true })
    const art = origin.hasArt && accountArt(el)
    if (el && art) covers.arrive(el, { target: art })
    else covers.cancel()
  }, [covered, covers])
  function accountArt(card?: HTMLElement | null) {
    const art = card?.querySelector<HTMLElement>('.tile-art')
    return art?.querySelector<HTMLElement>('[data-entity-key]') ?? art
  }
  function goTo(page: Omit<CatalogueRequest, 'id'>, focus?: string) {
    const active = document.activeElement === document.body ? returnTo.current : document.activeElement
    publicOrigin.current = {
      top: view.current?.scrollTop ?? 0,
      focus,
      part: active instanceof HTMLElement ? active : undefined
    }
    const kind = (['artist', 'album', 'user', 'playlist', 'rank', 'radio'] as const).find(
      (kind) => page.kind === kind + 'Id'
    )
    if (kind && focus && !page.coverOrigin) {
      const card = view.current?.querySelector<HTMLElement>('[data-item="' + CSS.escape(focus) + '"]')
      const art = accountArt(card)
      if (art) {
        // 公开详情使用目录标识，返回时仍按账号卡片的原始标识定位。
        publicOrigin.current.hasArt = true
        covers.capture(art, entityKey({ kind, source: page.source, id: page.term }))
      }
    }
    discover(page)
  }
  return { short, view, bindView, heading, returnTo, backButton, categoryAnchor, goTo }
}
