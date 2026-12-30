import { listInsets } from './listInsets'

// 回顶按钮悬浮在末行上方。拖柄、阅读位置和缩窗后的最大高度须使用同一块可操作区域。
function editorHeight(pane: HTMLElement) {
  const reserve = pane.matches('[data-return-space]:not([data-return-side])') ? listInsets(pane).space : 0
  return pane.clientHeight - reserve
}

// 保留 Chromium 原生缩放手柄及其选区和滚动条处理。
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
    // 随内容定高的弹窗不能将自身高度回传给子项。
    if (pane.clientHeight && (pane.scrollHeight > pane.clientHeight || pane.matches('.pref-page, .tool-body')))
      height = Math.min(height, editorHeight(pane))
  }
  const room = Math.floor(height * 0.8) + 'px'
  if (field.style.getPropertyValue('--textarea-room') !== room) field.style.setProperty('--textarea-room', room)
}

// Chromium 可直接提供文本坐标，无需复制文本到镜像或改变选择，旧引擎沿用原生光标滚动。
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
    // 光标位于屏外时用户仍可阅读其他位置。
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
  let correction = 0
  let visible = false
  let parked: HTMLTextAreaElement | undefined
  let anchor: { pane: HTMLElement; fraction: number; scroll: number } | undefined
  let reading: ReturnType<typeof readingPosition>

  // 保持编辑器上方空余空间的比例，单纯就近滚动会在最大化和还原时在上下边缘间跳动。
  function remember(field: HTMLTextAreaElement) {
    anchor = undefined
    const pane = scrollPanes(field).find((p) => p.scrollHeight > p.clientHeight)
    if (!pane) return
    const box = field.getBoundingClientRect()
    const room = editorHeight(pane) - box.height
    if (room <= 0) return
    const offset = box.top - pane.getBoundingClientRect().top - pane.clientTop
    anchor = { pane, fraction: Math.max(0, Math.min(1, offset / room)), scroll: pane.scrollTop }
  }

  function align(field: HTMLTextAreaElement) {
    // 拖动期间手柄跟随指针，即使仅密度变化也不能按拖动前的比例移位。
    if (!drag && anchor && anchor.pane.contains(field)) {
      const { pane, fraction } = anchor
      const box = field.getBoundingClientRect()
      const room = editorHeight(pane) - box.height
      const offset = box.top - pane.getBoundingClientRect().top - pane.clientTop
      if (room > 0) pane.scrollBy({ top: offset - room * fraction, behavior: 'instant' })
    }
    field.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    if (anchor) {
      // 最小行高可能大于回顶按钮上方的空位。此时按钮靠侧面停放，优先保证文本框本身完整可见。
      const { pane } = anchor
      const box = field.getBoundingClientRect()
      if (box.height > editorHeight(pane) && box.height <= pane.clientHeight) {
        const offset = box.top - pane.getBoundingClientRect().top - pane.clientTop
        const shift = Math.min(0, offset) + Math.max(0, offset + box.height - pane.clientHeight)
        if (shift) pane.scrollBy({ top: shift, behavior: 'instant' })
      }
      anchor.scroll = pane.scrollTop
    }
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

  // 仅撤销本次手势引入的滚动。矮窗口下高字段可跨两个滚动区，按从内到外的顺序消化位移。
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
      const height = editorHeight(pane)
      const inset = Math.max(0, Math.min(margin + padding, (height - rect.height) / 2))
      const delta = Math.max(-distance, bottom - (top + height - inset))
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
    // 原生手柄可在未聚焦编辑器时直接调整大小，保持与输入后拖动相同的焦点和视口锚点。
    field.focus({ preventScroll: true })
    drag = field
    pointer = event.pointerId
    lastHeight = rect.height
    // 文件查看器按内容调整弹窗尺寸，每次移动都居中会使手柄只移动请求距离的一半。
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

  // 桌面重排前记录意图，工作区稳定后交叉观察器可能已将编辑器判为屏外。
  function park() {
    if (drag) parked = drag
    else if (visible && document.activeElement instanceof HTMLTextAreaElement) parked = document.activeElement
  }

  function cancelCorrection() {
    if (correction) cancelAnimationFrame(correction)
    correction = 0
  }

  function pause() {
    park()
    finish()
    cancelCorrection()
    cancelAnimationFrame(frame)
    frame = 0
  }

  function resize() {
    if (frame) return
    cancelCorrection()
    const active = drag ?? parked ?? (visible ? document.activeElement : null)
    frame = requestAnimationFrame(() => {
      frame = 0
      for (const field of document.querySelectorAll('textarea[style]')) {
        if (field instanceof HTMLTextAreaElement && (field.style.height || field === drag) && field.clientHeight)
          fit(field)
      }
      // 编辑器上方换行会改变偏移，即使自身尺寸未变。用户已滚离焦点字段时保留其位置。
      if (
        active instanceof HTMLTextAreaElement &&
        active.clientHeight &&
        (active === drag || active === document.activeElement)
      ) {
        align(active)
        // 页头与回顶占位可能在本帧的尺寸观察回调中再次换行。只纠正重排，不拉回手动滚动。
        if (!drag && anchor) {
          const saved = anchor
          const top = active.getBoundingClientRect().top
          correction = requestAnimationFrame(() => {
            correction = 0
            if (active === document.activeElement && anchor === saved && saved.pane.scrollTop === saved.scroll &&
              Math.abs(active.getBoundingClientRect().top - top) > 1) align(active)
          })
        }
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
  // 跨屏可能只改变设备像素比，样式视口尺寸不变。
  function density() {
    matchMedia('(resolution: ' + devicePixelRatio + 'dppx)').addEventListener('change', () => {
      density()
      resize()
    }, { once: true, signal: listeners.signal })
  }
  density()
  focus(document.activeElement)
  for (const event of ['wheel', 'pointerdown', 'keydown'])
    window.addEventListener(event, cancelCorrection, options)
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
    // 不采纳自身纠正产生的截断偏移。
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
    cancelCorrection()
    listeners.abort()
    visibility.disconnect()
    cancelAnimationFrame(frame)
    finish()
  }
}
