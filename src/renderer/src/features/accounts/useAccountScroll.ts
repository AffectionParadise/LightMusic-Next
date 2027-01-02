import { useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { PersonalFeed } from '../../../../shared/sourceAccounts'
import type { Section } from './sections'

type Offsets = { session: number; results: number; page?: number }
type Position = Offsets & { section: Section; feed?: PersonalFeed; open: boolean }

// 仅在同一轮侧栏切换中保留位置。不同登录版本不能复用，详情和预览仍由各自的返回逻辑处理。
export type AccountScroll = { revision: number; saved?: Position }

function sessionOf(list: HTMLElement) {
  return list.closest('.account-content')?.querySelector<HTMLElement>('.account-session-scroll')
}

// 矮窗口合并为一个滚动区，跨布局时以会话和结果各自的起点为基准。
export function readAccountOffsets(list: HTMLElement): Offsets {
  const inner = sessionOf(list)
  if (!list.classList.contains('account-viewport'))
    return { session: inner?.scrollTop ?? 0, results: list.scrollTop }
  const rows = list.querySelector<HTMLElement>(':scope > .account-results')
  const top = list.getBoundingClientRect().top
  const results = rows ? Math.max(0, top - rows.getBoundingClientRect().top) : 0
  const session = inner && !results ? Math.max(0, top - inner.getBoundingClientRect().top) : 0
  return { session, results, page: list.scrollTop }
}

export function restoreAccountOffsets(list: HTMLElement, mark: Offsets, onAlign?: (top: number) => void) {
  const inner = sessionOf(list)
  if (!list.classList.contains('account-viewport')) {
    if (inner) inner.scrollTop = mark.session
    list.scrollTop = mark.results
    return
  }
  if (mark.page !== undefined) {
    list.scrollTop = mark.page
    return
  }
  const anchor = mark.results ? list.querySelector<HTMLElement>(':scope > .account-results') : inner
  const offset = mark.results || mark.session
  if (!anchor || !offset) return
  // 切换窗口尺寸会使会话换行，分类栏也会在下一帧收拢。布局稳定后立即结束校正。
  let placed = list.scrollTop
  const align = () => {
    if (list.scrollTop !== placed) return
    list.scrollTop += anchor.getBoundingClientRect().top - list.getBoundingClientRect().top + offset
    placed = list.scrollTop
    onAlign?.(placed)
  }
  align()
  let frame = 0
  const resize = new ResizeObserver(() => {
    align()
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      align()
      resize.disconnect()
    })
  })
  for (const header of list.querySelectorAll(':scope > :is(.account-top, .account-tabs, .recommendation-choices)'))
    resize.observe(header)
  return () => {
    cancelAnimationFrame(frame)
    resize.disconnect()
  }
}

export function useAccountScroll(
  memory: AccountScroll | undefined,
  section: Section,
  feed: PersonalFeed | undefined,
  view: RefObject<HTMLDivElement | null>,
  ready: boolean,
  nested: boolean
) {
  const [initial] = useState(() => {
    const position = memory?.saved
    return !nested && position?.section === section && position.feed === feed ? position : undefined
  })
  const [open, setOpen] = useState(initial?.open ?? false)
  const pending = useRef(initial)
  const save = useEffectEvent(() => {
    const list = view.current
    if (!memory || !list || nested || !ready) return
    memory.saved = { ...readAccountOffsets(list), section, feed, open }
  })
  useLayoutEffect(() => {
    const panel = view.current?.closest<HTMLElement>('.account-content')
    if (!panel || !memory) return
    // 网络返回前已开始操作时，不能用旧位置覆盖用户的新滚动。
    const cancel = () => { pending.current = undefined }
    const controller = new AbortController()
    for (const type of ['wheel', 'pointerdown', 'keydown'])
      panel.addEventListener(type, cancel, { capture: true, passive: true, signal: controller.signal })
    return () => {
      controller.abort()
      save()
    }
  }, [memory, view])
  useLayoutEffect(() => {
    const mark = pending.current
    const list = view.current
    if (!mark || !list || !ready) return
    pending.current = undefined
    if (nested || section !== mark.section || feed !== mark.feed) return
    return restoreAccountOffsets(list, mark)
  }, [view, ready, nested, feed, section])
  return [open, setOpen] as const
}
