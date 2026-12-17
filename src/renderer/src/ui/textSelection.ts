import type { MouseEvent } from 'react'

// Chromium dispatches click after a drag that ends inside a link.
export function selectedTextIn(event: MouseEvent<HTMLElement>) {
  if (!event.detail || event.shiftKey || event.ctrlKey || event.metaKey) return false
  const selection = window.getSelection()
  return !!selection && !selection.isCollapsed && selection.containsNode(event.currentTarget, true)
}

// Chromium normally treats a drag inside a native button as a press. Keep
// keyboard activation and actual clicks native, but select text during a drag.
export function selectLinkText(event: MouseEvent<HTMLButtonElement>) {
  if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey) return
  const button = event.currentTarget
  const { clientX: x, clientY: y } = event
  const start = document.caretRangeFromPoint(x, y)
  if (
    !start ||
    start.startContainer.nodeType !== Node.TEXT_NODE ||
    !button.contains(start.startContainer) ||
    getComputedStyle(event.target as Element).userSelect !== 'text'
  )
    return
  const selection = window.getSelection()
  if (!selection) return
  // Suppress the browser's button drag, which cancels mousemove after a few pixels.
  event.preventDefault()
  button.focus({ preventScroll: true })
  selection.removeAllRanges()
  const listeners = new AbortController()
  const stop = () => listeners.abort()
  const options = { signal: listeners.signal }
  window.addEventListener('blur', stop, options)
  window.addEventListener('mouseup', stop, options)
  window.addEventListener(
    'mousemove',
    (move) => {
      if (!(move.buttons & 1) || !button.isConnected) return stop()
      if (Math.hypot(move.clientX - x, move.clientY - y) < 3) return
      const end = document.caretRangeFromPoint(move.clientX, move.clientY)
      if (end && button.contains(end.startContainer))
        selection.setBaseAndExtent(
          start.startContainer,
          start.startOffset,
          end.startContainer,
          end.startOffset
        )
    },
    options
  )
}
