import type { KeyboardEvent } from 'react'

// 视频标题和作者共享封面所在的网格位置。上下移动时优先保留相同操作。
export function accountGridKeys(e: KeyboardEvent<HTMLDivElement>) {
  if (
    e.defaultPrevented ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.shiftKey ||
    e.nativeEvent.isComposing
  )
    return
  const target = e.target
  if (
    !(target instanceof HTMLButtonElement) ||
    !target.matches(
      '.tile > button:first-child, .video-poster, .account-video-title, .account-video-author'
    )
  )
    return
  if (!['Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
  const buttons = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>(
      ':scope > .tile > button:first-child:enabled, :scope > .video-card > .video-poster:enabled'
    )
  )
  const caption = target.closest('.account-video-caption')
  const poster = caption?.parentElement?.querySelector<HTMLButtonElement>('.video-poster')
  const position = buttons.indexOf(poster ?? target)
  if (position < 0) return
  e.preventDefault()
  e.stopPropagation()
  const columns = getComputedStyle(e.currentTarget).gridTemplateColumns.split(' ').length
  const next =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? buttons.length - 1
        : position +
          (e.key === 'ArrowDown'
            ? columns
            : e.key === 'ArrowUp'
              ? -columns
              : e.key === 'ArrowRight'
                ? 1
                : -1)
  const destination = buttons[Math.max(0, Math.min(buttons.length - 1, next))]
  const part = target.matches('.account-video-title')
    ? '.account-video-title'
    : '.account-video-author'
  const button = caption
    ? (destination.parentElement?.querySelector<HTMLButtonElement>(part + ':enabled') ?? destination)
    : destination
  button.focus({ preventScroll: true })
  button.scrollIntoView({ block: 'nearest' })
}
