import { useLayoutEffect, useRef } from 'react'
import { forwardedWheel, verticalWheel, wheelPixels } from '../../lib/wheel'

export function revealFeed(element: HTMLElement | null) {
  element?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

// 订阅栏在窄窗下变成横排。只在横向确有溢出且无纵向滚动时接管普通滚轮。
export function bindFeedList(list: HTMLDivElement | null) {
  if (!list) return
  const move = forwardedWheel(list, 'left')
  const wheel = (event: WheelEvent) => {
    if (!verticalWheel(event) || list.scrollHeight > list.clientHeight + 1 || list.scrollWidth <= list.clientWidth + 1) return
    event.preventDefault()
    move(wheelPixels(event, list.clientWidth))
  }
  // 换行方向变化时只跟随焦点所在行。用户另选了搜索框或回顶键时保留自主滚动位置。
  const keepVisible = () => revealFeed(list.querySelector('.podcast-feed:focus-within'))
  const resize = new ResizeObserver(keepVisible)
  resize.observe(list)
  list.addEventListener('wheel', wheel, { passive: false })
  return () => {
    resize.disconnect()
    list.removeEventListener('wheel', wheel)
  }
}

// 禁用或移除订阅行时，先把焦点留在弹窗。任务结束后只接回失去的焦点，
// 不打断用户在等待期间转到的搜索框、关闭按钮或其他弹窗。
export function usePodcastShelf(busy: boolean) {
  const shelf = useRef<HTMLDivElement>(null)
  const address = useRef<HTMLInputElement>(null)
  const pending = useRef<number | 'selected' | null>(null)
  useLayoutEffect(() => {
    const index = pending.current
    if (index === null) return
    if (!busy) pending.current = null
    const dialog = (shelf.current ?? address.current)?.closest<HTMLElement>('[role="dialog"]')
    if (!dialog || dialog.closest('[inert]') || document.querySelector('dialog:modal')) return
    const active = document.activeElement
    if (active !== document.body && active !== dialog && !(dialog.contains(active) && active?.matches(':disabled'))) return
    if (busy) {
      dialog.focus({ preventScroll: true })
      return
    }
    const rows = shelf.current?.querySelectorAll<HTMLButtonElement>('.podcast-feed > button[aria-pressed]')
    const row = index === 'selected'
      ? shelf.current?.querySelector<HTMLButtonElement>('.podcast-feed > [aria-pressed="true"]')
      : rows?.[Math.min(index, rows.length - 1)]
    const target = row ?? address.current ?? shelf.current?.querySelector('input')
    target?.focus({ preventScroll: true })
    if (row) revealFeed(row.parentElement)
  }, [busy])
  return { shelf, address, pending }
}
