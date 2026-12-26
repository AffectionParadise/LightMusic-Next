// Keep Chromium's resize grip, including its selection and scrollbar handling.
// Only a manually sized field needs a limit from its surrounding scroll pane.
function fit(field: HTMLTextAreaElement) {
  let height = window.innerHeight
  for (let pane = field.parentElement; pane; pane = pane.parentElement) {
    if (!pane.clientHeight || pane.clientHeight >= height) continue
    if (pane.scrollHeight <= pane.clientHeight && !pane.matches('.pref-page, .tool-body')) continue
    if (['auto', 'scroll'].includes(getComputedStyle(pane).overflowY)) height = pane.clientHeight
  }
  field.style.setProperty('--textarea-room', Math.floor(height * 0.8) + 'px')
}

export function watchTextareaResize() {
  let drag: HTMLTextAreaElement | undefined
  let pointer = -1
  let lastHeight = 0
  let frame = 0
  // Follow growth at the scroll edge, never after release. An outstanding
  // smooth scroll could move the grip under a second pointer press.
  function revealGrip() {
    if (!drag?.isConnected) return
    const height = drag.offsetHeight
    if (height > lastHeight) {
      drag.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    }
    lastHeight = height
  }
  const observer = new ResizeObserver(revealGrip)

  function finish(event?: PointerEvent) {
    if (!drag || (event && event.pointerId !== pointer)) return
    observer.disconnect()
    if (event?.type === 'pointerup') revealGrip()
    delete drag.dataset.resizing
    drag = undefined
  }

  function start(event: PointerEvent) {
    const field = event.target
    if (!event.isPrimary || event.button !== 0) return
    finish()
    if (!(field instanceof HTMLTextAreaElement) || field.disabled) return
    const rect = field.getBoundingClientRect()
    const css = getComputedStyle(field)
    const edge = css.direction === 'rtl' ? event.clientX - rect.left : rect.right - event.clientX
    const grip = parseFloat(css.getPropertyValue('--textarea-gutter')) || 14
    if (edge > grip || rect.bottom - event.clientY > grip || css.resize !== 'vertical') return
    drag = field
    pointer = event.pointerId
    lastHeight = field.offsetHeight
    // The file viewer sizes the whole dialog to its contents. Centering it
    // on every move would move the grip only half the requested distance.
    const viewer = field.closest<HTMLElement>('.lyricFile > .dialog')
    if (viewer && !viewer.hasAttribute('data-file-inset')) {
      viewer.style.setProperty('--file-inset', viewer.offsetTop + 'px')
      viewer.dataset.fileInset = ''
    }
    fit(field)
    field.dataset.resizing = ''
    observer.observe(field, { box: 'border-box' })
  }

  function resize() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      for (const viewer of document.querySelectorAll<HTMLElement>('[data-file-inset]')) {
        delete viewer.dataset.fileInset
        viewer.style.removeProperty('--file-inset')
      }
      for (const field of document.querySelectorAll('textarea[style]')) {
        if (field instanceof HTMLTextAreaElement && field.style.height && field.clientHeight) fit(field)
      }
    })
  }

  const listeners = new AbortController()
  const options = { capture: true, signal: listeners.signal }
  window.addEventListener('pointerdown', start, options)
  window.addEventListener('pointerup', finish, options)
  window.addEventListener('pointercancel', finish, options)
  window.addEventListener('blur', () => finish(), { signal: listeners.signal })
  window.addEventListener('resize', resize, { signal: listeners.signal })
  return () => {
    listeners.abort()
    cancelAnimationFrame(frame)
    finish()
  }
}
