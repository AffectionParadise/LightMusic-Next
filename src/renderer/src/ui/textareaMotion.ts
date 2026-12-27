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

// Chromium exposes text coordinates without cloning the value into a mirror
// or changing the selection. Older engines can keep native caret scrolling.
type TextareaWithRanges = HTMLTextAreaElement & {
  createValueRange?: (start: number, end: number) => { getBoundingClientRect(): DOMRect; disconnect(): void }
}
function lineAt(field: TextareaWithRanges, index: number) {
  const range = field.createValueRange?.(index, index)
  if (!range) return
  const rect = range.getBoundingClientRect()
  range.disconnect()
  if (rect.height) return { index, top: rect.top - field.getBoundingClientRect().top, height: rect.height }
}

function readingPosition(field: HTMLTextAreaElement) {
  const scroll = field.scrollTop
  if (field.scrollHeight <= field.clientHeight) return
  if (field.scrollHeight - field.clientHeight - scroll < 1) return { scroll, edge: 'bottom' }
  const caret = field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd
  let line = lineAt(field, caret)
  if (!line || line.top < 0 || line.top + line.height > field.clientHeight) {
    // The user can read elsewhere while the caret remains off screen.
    if (scroll < 1) return { scroll, edge: 'top' }
    const box = field.getBoundingClientRect()
    const point = document.caretPositionFromPoint?.(box.left + box.width / 2, box.top + box.height / 2)
    if (point?.offsetNode !== field) return
    line = lineAt(field, point.offset)
  }
  if (line) return { scroll, line }
}

export function watchTextareaResize() {
  let drag: HTMLTextAreaElement | undefined
  let pointer = -1
  let lastHeight = 0
  let frame = 0
  let visible = false
  let parked: HTMLTextAreaElement | undefined
  let anchor: { pane: HTMLElement; fraction: number; scroll: number } | undefined
  let reading: ReturnType<typeof readingPosition>

  // Preserve the proportion of free space above the editor. A nearest-edge
  // scroll alone alternates between the top and bottom on maximize/restore.
  function remember(field: HTMLTextAreaElement) {
    anchor = undefined
    const pane = scrollPanes(field).find((p) => p.scrollHeight > p.clientHeight)
    if (!pane) return
    const box = field.getBoundingClientRect()
    const room = pane.clientHeight - box.height
    if (room <= 0) return
    const offset = box.top - pane.getBoundingClientRect().top - pane.clientTop
    anchor = { pane, fraction: Math.max(0, Math.min(1, offset / room)), scroll: pane.scrollTop }
  }

  function align(field: HTMLTextAreaElement) {
    // During a gesture the pointer owns the grip. Applying the pre-drag
    // fraction here would shift it even on a density-only change.
    if (!drag && anchor && anchor.pane.contains(field)) {
      const { pane, fraction } = anchor
      const box = field.getBoundingClientRect()
      const room = pane.clientHeight - box.height
      const offset = box.top - pane.getBoundingClientRect().top - pane.clientTop
      if (room > 0) pane.scrollBy({ top: offset - room * fraction, behavior: 'instant' })
    }
    field.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    if (anchor) anchor.scroll = anchor.pane.scrollTop
    if (!drag && reading) {
      if (reading.edge) field.scrollTop = reading.edge === 'bottom' ? field.scrollHeight : 0
      else if (reading.line && reading.line.index <= field.textLength) {
        const current = lineAt(field, reading.line.index)
        if (current) field.scrollTop += current.top - Math.min(reading.line.top, field.clientHeight - current.height)
      }
      reading.scroll = field.scrollTop
    }
  }

  const visibility = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.target === document.activeElement) visible = entry.isIntersecting
    }
  })
  function focus(field: EventTarget | null) {
    if (!(field instanceof HTMLTextAreaElement)) return
    if (field === parked) return
    visibility.disconnect()
    parked = undefined
    remember(field)
    reading = readingPosition(field)
    visible = true
    visibility.observe(field)
  }

  // Reverse only scroll introduced by this gesture. A tall field may straddle
  // two scroll ports in short windows. Consume the displacement inside out.
  let followed = new Map<HTMLElement, number>()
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
    if (drag === document.activeElement) {
      remember(drag)
      reading = readingPosition(drag)
    }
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

  // Capture intent before the desktop reflows. IntersectionObserver may
  // already report the editor as offscreen by the time the work area settles.
  function park() {
    if (drag) parked = drag
    else if (visible && document.activeElement instanceof HTMLTextAreaElement) parked = document.activeElement
  }

  function pause() {
    park()
    finish()
    cancelAnimationFrame(frame)
    frame = 0
  }

  function resize() {
    if (frame) return
    const active = drag ?? parked ?? (visible ? document.activeElement : null)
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
        align(active)
      }
      if (drag) {
        lastHeight = drag.getBoundingClientRect().height
        followed = new Map(scrollPanes(drag).map((pane) => [pane, followed.get(pane) ?? 0]))
      }
    })
  }

  function recover() {
    resize()
    parked = undefined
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
    if (e.target instanceof HTMLTextAreaElement && e.target !== document.activeElement) {
      visibility.unobserve(e.target)
      visible = false
      parked = undefined
      anchor = undefined
      reading = undefined
    }
  }, options)
  window.addEventListener('selectionchange', (e) => {
    if (e.target instanceof HTMLTextAreaElement && e.target === document.activeElement && !frame && !drag)
      reading = readingPosition(e.target)
  }, options)
  window.addEventListener('scroll', (e) => {
    const field = document.activeElement
    if (frame || drag || !(field instanceof HTMLTextAreaElement)) return
    if (e.target === field) {
      if (field.scrollTop !== reading?.scroll) reading = readingPosition(field)
      return
    }
    if (!(e.target instanceof HTMLElement) || !e.target.contains(field)) return
    // Do not adopt the clamped offset produced by our own correction.
    if (anchor?.pane === e.target && anchor.scroll === e.target.scrollTop) return
    parked = undefined
    remember(field)
  }, options)
  window.addEventListener('pointerdown', start, options)
  window.addEventListener('pointermove', (e) => {
    if (drag && !(e.buttons & 1)) finish(e)
  }, options)
  window.addEventListener('pointerup', finish, options)
  window.addEventListener('pointercancel', finish, options)
  window.addEventListener('blur', () => finish(), { signal: listeners.signal })
  window.addEventListener('resize', resize, { signal: listeners.signal })
  window.addEventListener('desktop-paused', pause, { signal: listeners.signal })
  window.addEventListener('desktop-changing', park, { signal: listeners.signal })
  window.addEventListener('desktop-recovered', recover, { signal: listeners.signal })
  const stopVisibility = window.light?.onMainVisible?.((shown) => (shown ? recover() : pause()))
  return () => {
    stopVisibility?.()
    listeners.abort()
    visibility.disconnect()
    cancelAnimationFrame(frame)
    finish()
  }
}
