import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'
import type { AccountRequest, PersonalItem, SyncPreview } from '../../../../shared/sourceAccounts'
import type { Section } from './sections'
import type { Loaded } from './pages'
import type { Page } from './useAccountPaging'
import { useAccountFocus, type AccountLocation } from './useAccountFocus'

export type AccountAnchor = {
  top: number
  focus?: string
  more?: boolean
}

type Options = AccountLocation & {
  section: Section
  route?: Page
  data?: Loaded
  busy: boolean
  message: string
  plan?: SyncPreview
  detail?: PersonalItem
  recording?: PersonalItem
  revision: number
  resolvedDiscussion?: object
}

export function useAccountNavigation(options: Options) {
  const { busy, message, covered, section, route, data, covers, plan, detail, recording, revision, resolvedDiscussion } = options
  const focus = useAccountFocus(options, section, route)
  const { view, returnTo, heading, backButton } = focus
  const anchor = useRef<AccountAnchor>(undefined)
  // 加载状态会替换工具栏，按动作查找新按钮。
  const toolbarFocus = useRef<'variant' | 'sync' | 'cancel-preview' | 'refresh' | 'retry' | undefined>(
    undefined
  )
  useLayoutEffect(() => {
    if (busy || (!returnTo.current && !toolbarFocus.current)) return
    const previous = returnTo.current
    returnTo.current = null
    const action = toolbarFocus.current
    toolbarFocus.current = undefined
    if (document.activeElement !== document.body || covered) return
    if (action) {
      const name = action === 'cancel-preview' && !plan ? 'sync' : action
      const selector = name === 'retry' ? '.account-recovery button:last-child' : '.account-' + name
      const root = view.current
      const target =
        root?.querySelector<HTMLButtonElement>(selector + ':enabled') ??
        root?.querySelector<HTMLButtonElement>('.account-recovery button:enabled') ??
        root?.querySelector<HTMLButtonElement>('.account-refresh:enabled')
      target?.focus()
      return
    }
    const target = previous?.isConnected ? previous : backButton()
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }, [busy, revision, message, resolvedDiscussion, plan, covered])
  useLayoutEffect(() => {
    const mark = anchor.current,
      el = view.current
    if (!mark || !el || plan) return
    anchor.current = undefined
    el.scrollTop = mark.top
    if (mark.focus) {
      const row = Array.from(el.querySelectorAll<HTMLElement>('[data-item]')).find(
        (row) => row.dataset.item === mark.focus
      )
      const trigger = mark.more ? row?.querySelector<HTMLButtonElement>('.resource-more:enabled') : null
      const target =
        trigger ??
        row?.querySelector<HTMLButtonElement>('.account-video-title:enabled') ??
        (row?.matches('.tile') ? row.querySelector('button') : row)
      target?.focus({ preventScroll: true })
    }
  }, [data, plan, recording])
  useLayoutEffect(() => {
    covers.arrive(view.current)
  }, [covers, detail, recording])
  useLayoutEffect(() => {
    if (recording) {
      const target = backButton() ?? view.current?.querySelector<HTMLElement>('.account-recording button')
      target?.focus({ preventScroll: true })
      if (target?.closest('.account-viewport')) target.scrollIntoView({ block: 'nearest' })
    }
  }, [recording])
  function saveFocus(q: AccountRequest, append: boolean) {
    const focused = document.activeElement
    const openingComments = q.op === 'link' && q.target === 'comments'
    if (!append) {
      toolbarFocus.current = undefined
      if (q.op === 'feed' && 'variant' in q) toolbarFocus.current = 'variant'
      else if (q.op === 'preview' && focused?.matches('.account-sync'))
        toolbarFocus.current = plan ? 'sync' : 'cancel-preview'
      else if (q.op === 'feed' && focused?.matches('.account-recovery button'))
        toolbarFocus.current = 'retry'
      else if (q.op === 'feed' && focused?.matches('.account-refresh')) toolbarFocus.current = 'refresh'
    }
    if (
      !append &&
      focused instanceof HTMLElement &&
      (openingComments ||
        focused.matches('.account-item.video-card button') ||
        heading.current?.parentElement?.contains(focused))
    )
      returnTo.current = focused
  }
  return { ...focus, anchor, toolbarFocus, saveFocus }
}

// 首次请求推迟到挂载完成，StrictMode 重放或中途卸载时撤销尚未执行的排队动作。
export function useAccountKeys(
  heading: ReturnType<typeof useAccountFocus>['heading'],
  enter: () => void,
  previous: () => void
) {
  const start = useEffectEvent(enter)
  const goBack = useEffectEvent(previous)
  useEffect(() => {
    let alive = true
    queueMicrotask(() => {
      if (alive) start()
    })
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return
      if (!(event.altKey ? event.key === 'ArrowLeft' : event.key === 'Escape')) return
      if (
        !heading.current?.getClientRects().length ||
        heading.current.closest('[inert]') ||
        document.querySelector('dialog:modal,.popup-menu,.popup-layer:not([inert]) > .backdrop')
      )
        return
      event.preventDefault()
      event.stopPropagation()
      goBack()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      alive = false
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])
}
