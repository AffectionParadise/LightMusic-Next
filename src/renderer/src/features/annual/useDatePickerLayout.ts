import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { usePreviewExit } from '../../lib/Interactions'
import { openModal, closeModal } from '../../ui/modalMotion'

const wideQuery = '(min-width: 880px)'

// 模态框隔离播放快捷键并锚定工具栏，高缩放时为日历和页脚留足空间。
export function useDatePickerLayout(trigger: RefObject<HTMLButtonElement | null>) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    const anchor = trigger.current!
    const place = () => {
      const bar = anchor.parentElement!.getBoundingClientRect()
      const rightAligned = bar.right - node.offsetWidth
      const x = Math.min(
        innerWidth - node.offsetWidth - 12,
        anchor.dataset.range ? Math.max(bar.left, rightAligned) : rightAligned
      )
      const y = Math.min(innerHeight - node.offsetHeight - 12, bar.bottom + 6)
      node.style.left = Math.max(12, x) + 'px'
      node.style.top = Math.max(12, y) + 'px'
    }
    // 直接聚焦选中日期，避免先选中起始输入框的文字。
    node.querySelector<HTMLButtonElement>('[data-cell][tabindex="0"]')?.setAttribute('autofocus', '')
    openModal(node)
    place()
    const observer = new ResizeObserver(place)
    observer.observe(node)
    observer.observe(anchor.parentElement!)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('resize', place)
      observer.disconnect()
      closeModal(node)
      anchor.focus({ preventScroll: true })
    }
  }, [trigger])
  const focusGrid = useRef(true)
  const [wide, setWide] = useState(() => matchMedia(wideQuery).matches)
  const [hover, point] = useState<number>()
  usePreviewExit(hover !== undefined, () => point(undefined))
  useLayoutEffect(() => {
    const breakpoint = matchMedia(wideQuery)
    const resize = () => {
      point(undefined)
      setWide(breakpoint.matches)
    }
    breakpoint.addEventListener('change', resize)
    return () => breakpoint.removeEventListener('change', resize)
  }, [])
  useLayoutEffect(() => {
    const node = ref.current!
    if (focusGrid.current) {
      node.querySelector<HTMLButtonElement>('[data-cell][tabindex="0"]')?.focus({ preventScroll: true })
      focusGrid.current = false
    }
  })
  return { ref, focusGrid, wide, hover, point }
}
