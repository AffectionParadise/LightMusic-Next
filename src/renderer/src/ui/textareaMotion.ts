// Keep Chromium's resize grip, including its selection and scrollbar handling.
function scrollPanes(field: HTMLTextAreaElement) {
  const panes: HTMLElement[] = []
  for (let pane = field.parentElement; pane; pane = pane.parentElement) {
    if (['auto', 'scroll'].includes(getComputedStyle(pane).overflowY)) panes.push(pane)
  }
  return panes
}

function fit(field: HTMLTextAreaElement, panes = scrollPanes(field)) {
  let height = window.innerHeight
  for (const pane of panes) {
    // Do not feed a content-sized dialog's own height back into its child.
    if (pane.clientHeight && (pane.scrollHeight > pane.clientHeight || pane.matches('.pref-page, .tool-body')))
      height = Math.min(height, pane.clientHeight)
  }
  const room = Math.floor(height * 0.8) + 'px'
  if (field.style.getPropertyValue('--textarea-room') !== room) field.style.setProperty('--textarea-room', room)
}

export function watchTextareaResize() {
  let drag: HTMLTextAreaElement | undefined
  let pointer = -1
  let lastHeight = 0
  let frame = 0
  let visible = false
  const visibility = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.target === document.activeElement) visible = entry.isIntersecting
    }
  })
  function focus(field: EventTarget | null) {
    if (!(field instanceof HTMLTextAreaElement)) return
    visibility.disconnect()
    visible = true
    visibility.observe(field)
  }

  // Reverse only scroll introduced by this gesture. A tall field may straddle
  // two scroll ports in short windows. Consume the displacement inside out.
  const followed = new Map<HTMLElement, number>()
  function revealGrip() {
    if (!drag?.isConnected) return
    const rect = drag.getBoundingClientRect()
    if (rect.height === lastHeight) return
    const margin = parseFloat(getComputedStyle(drag).scrollMarginBottom)
    let bottom = rect.bottom
    for (const [pane, distance] of followed) {
      if (pane.scrollHeight <= pane.clientHeight) continue
      const top = pane.getBoundingClientRect().top + pane.clientTop
      const padding = parseFloat(getComputedStyle(pane).scrollPaddingBottom) || 0
      const inset = Math.max(0, Math.min(margin + padding, (pane.clientHeight - rect.height) / 2))
      const delta = Math.max(-distance, bottom - (top + pane.clientHeight - inset))
      if (Math.abs(delta) < 0.5) continue
      const before = pane.scrollTop
      pane.scrollBy({ top: delta, behavior: 'instant' })
      const moved = pane.scrollTop - before
      followed.set(pane, Math.max(0, distance + moved))
      bottom -= moved
    }
    lastHeight = rect.height
  }
  const observer = new ResizeObserver(revealGrip)

  function finish(event?: PointerEvent) {
    if (!drag || (event && event.pointerId !== pointer)) return
    observer.disconnect()
    if (event?.type === 'pointerup') revealGrip()
    followed.clear()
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
    // Chromium's native grip can resize an unfocused editor without selecting
    // it. Keep the same focus and viewport anchor as a drag after typing.
    field.focus({ preventScroll: true })
    drag = field
    pointer = event.pointerId
    lastHeight = rect.height
    // The file viewer sizes the whole dialog to its contents. Centering it
    // on every move would move the grip only half the requested distance.
    const viewer = field.closest<HTMLElement>('.lyricFile > .dialog')
    if (viewer && !viewer.hasAttribute('data-file-inset')) {
      viewer.style.setProperty('--file-inset', (viewer.offsetTop / innerHeight) * 100 + 'vh')
      viewer.dataset.fileInset = ''
    }
    const panes = scrollPanes(field)
    fit(field, panes)
    for (const pane of panes) followed.set(pane, 0)
    field.dataset.resizing = ''
    observer.observe(field, { box: 'border-box' })
  }

  function resize() {
    if (frame) return
    const active = drag ?? (visible ? document.activeElement : null)
    frame = requestAnimationFrame(() => {
      frame = 0
      for (const field of document.querySelectorAll('textarea[style]')) {
        if (field instanceof HTMLTextAreaElement && (field.style.height || field === drag) && field.clientHeight)
          fit(field)
      }
      // Wrapping above an editor changes its offset even if its size stayed
      // fixed. Respect a user who has scrolled away from the focused field.
      if (
        active instanceof HTMLTextAreaElement &&
        active.clientHeight &&
        (active === drag || active === document.activeElement)
      ) {
        active.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      }
      if (drag) {
        lastHeight = drag.getBoundingClientRect().height
        followed.clear()
        for (const pane of scrollPanes(drag)) followed.set(pane, 0)
      }
    })
  }

  const listeners = new AbortController()
  const options = { capture: true, signal: listeners.signal }
  // A monitor handoff can change the pixel ratio with no CSS viewport resize.
  function density() {
    matchMedia('(resolution: ' + devicePixelRatio + 'dppx)').addEventListener('change', () => {
      density()
      resize()
    }, { once: true, signal: listeners.signal })
  }
  density()
  focus(document.activeElement)
  window.addEventListener('focusin', (e) => focus(e.target), options)
  window.addEventListener('focusout', (e) => {
    if (e.target instanceof HTMLTextAreaElement) {
      visibility.unobserve(e.target)
      visible = false
    }
  }, options)
  window.addEventListener('pointerdown', start, options)
  window.addEventListener('pointermove', (e) => {
    if (drag && !(e.buttons & 1)) finish(e)
  }, options)
  window.addEventListener('pointerup', finish, options)
  window.addEventListener('pointercancel', finish, options)
  window.addEventListener('blur', () => finish(), { signal: listeners.signal })
  window.addEventListener('resize', resize, { signal: listeners.signal })
  return () => {
    listeners.abort()
    visibility.disconnect()
    cancelAnimationFrame(frame)
    finish()
  }
}
