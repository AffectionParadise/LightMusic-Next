import { useCallback, useLayoutEffect, useRef } from 'react'
import { entityKey } from '../../../../shared/model'
import type { PersonalFeed } from '../../../../shared/sourceAccounts'
import type { ArtworkMotion } from '../../lib/entityMotion'
import type { CatalogueRequest } from '../catalogue/SearchPanel'
import { shortAccountQuery, useShortAccount } from './accountViewport'
import { readAccountOffsets, restoreAccountOffsets } from './useAccountScroll'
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
  // 切换滚动容器时旧元素可能已失去溢出，须在滚动时记住位置。
  const resume = useRef<ReturnType<typeof readAccountOffsets>>(undefined)
  const alignedTop = useRef<number>(undefined)
  const bindView = useCallback((node: HTMLDivElement) => {
    view.current = node
    const panel = node.closest('.account-content')
    const combined = node.classList.contains('account-viewport')
    const media = window.matchMedia(shortAccountQuery)
    const remember = (event: Event) => {
      // 窗口变高时，浏览器可能在断点通知前先压缩滚动范围并派发 scroll。
      if (combined !== media.matches) return
      const target = event.target
      if (target !== node && (combined || !(target instanceof HTMLElement) || !target.matches('.account-session-scroll'))) return
      // 合并后标题栏还会换行，校正触发的滚动不能把中间帧的位置记回分栏。用户滚动后立即接管。
      if (combined && alignedTop.current === node.scrollTop) return
      alignedTop.current = undefined
      resume.current = readAccountOffsets(node)
    }
    panel?.addEventListener('scroll', remember, true)
    return () => {
      panel?.removeEventListener('scroll', remember, true)
      alignedTop.current = undefined
      view.current = null
    }
  }, [])
  useLayoutEffect(() => {
    const node = view.current
    if (!node) return
    const cancel = resume.current && restoreAccountOffsets(node, resume.current, top => {
      alignedTop.current = top
    })
    const active = document.activeElement
    // 回顶后焦点在滚动区本身。换成统一滚动时，定位旧容器会把已恢复的另一栏拉回起点。
    // 只有容器焦点跟随滚动权，实际操作中的按钮和输入框仍按原位置显示。
    if (active instanceof HTMLElement && active.matches('.account-stack, .account-session-scroll, .account-results') &&
      (node.contains(active) || active.contains(node))) {
      node.focus({ preventScroll: true })
    } else if (active instanceof HTMLElement && node.contains(active)) {
      active.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
    return cancel
  }, [short])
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
