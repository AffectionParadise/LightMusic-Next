import './modalMotion.css'

// Keep only a non-interactive paint of the departing surface. The real dialog
// closes synchronously so confirmations, focus restoration and commands do not
// depend on animation events. A new surface always wins over a pending exit.
const exits = new WeakMap<Document, () => void>()

function dismissExit(doc: Document) {
  exits.get(doc)?.()
}

function leave(node: HTMLElement, modal: boolean) {
  const doc = node.ownerDocument
  const root = node.closest(modal ? 'main' : '[data-reduce]') ?? node.closest('main') ?? doc.body
  if (
    !node.isConnected ||
    !node.getClientRects().length ||
    node.closest(modal ? '.reduce,.still-overlays' : '.reduce,.still-lists,[data-reduce="true"]') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return
  const rect = node.getBoundingClientRect()
  const style = getComputedStyle(node)
  if (!rect.width || !rect.height || Number(style.opacity) <= 0) return
  dismissExit(doc)
  const shell = doc.createElement('div')
  shell.setAttribute('aria-hidden', 'true')
  shell.inert = true
  shell.dataset.surfaceExit = modal ? 'modal' : 'inline'
  shell.popover = 'manual'
  // A manual popover paints above the previous stacking context without
  // taking focus, dismissing menus or making the underlying document inert.
  Object.assign(shell.style, {
    position: 'fixed',
    inset: '0',
    margin: '0',
    padding: '0',
    border: '0',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    pointerEvents: 'none',
    color: 'inherit',
    background: 'transparent'
  })
  if (modal) {
    const backdrop = getComputedStyle(node, '::backdrop')
    shell.style.backgroundColor = backdrop.backgroundColor
    shell.style.backdropFilter = backdrop.backdropFilter
    shell.style.opacity = backdrop.opacity
  }
  const copy = node.cloneNode(true) as HTMLElement
  // A clone has empty canvases and its CSS animations are disabled. Preserve
  // the displayed frame only on artwork that opts into the short exit paint.
  const frames = node.querySelectorAll<HTMLElement | SVGElement>('[data-modal-frame]')
  copy.querySelectorAll<HTMLElement | SVGElement>('[data-modal-frame]').forEach((target, i) => {
    const source = frames[i]
    if (source instanceof HTMLCanvasElement && target instanceof HTMLCanvasElement)
      target.getContext('2d')?.drawImage(source, 0, 0)
    const { transform, opacity, maskImage } = getComputedStyle(source)
    Object.assign(target.style, { transform, opacity, maskImage })
  })
  if (copy.hasAttribute('data-dialog-blend')) {
    delete copy.dataset.dialogBlend
    copy.style.backgroundImage = style.backgroundImage
  }
  copy.removeAttribute('open')
  copy.removeAttribute('id')
  for (const child of copy.querySelectorAll('[id],[autofocus],[name]')) {
    child.removeAttribute('id')
    child.removeAttribute('autofocus')
    child.removeAttribute('name')
  }
  Object.assign(copy.style, {
    position: 'absolute',
    inset: 'auto',
    margin: '0',
    top: rect.top + 'px',
    left: rect.left + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px',
    display: style.display,
    gridTemplateRows: style.gridTemplateRows,
    opacity: style.opacity,
    animation: 'none',
    transform: 'none',
    translate: 'none',
    scale: 'none'
  })
  shell.append(copy)
  root.append(shell)
  try {
    shell.showPopover()
  } catch {
    shell.remove()
    return
  }
  // A window can change aspect ratio immediately after a picker closes.
  // Never leave a paint at obsolete coordinates (notably on Music Island).
  const discard = () => {
    window.removeEventListener('resize', discard)
    if (exits.get(doc) === discard) exits.delete(doc)
    shell.remove()
  }
  exits.set(doc, discard)
  window.addEventListener('resize', discard)
  // A short viewport may scroll the dialog itself or an inner section.
  // cloneNode copies neither offset, so preserve the visible frame on exit.
  copy.scrollTop = node.scrollTop
  copy.scrollLeft = node.scrollLeft
  const scrollers = '.scroll,textarea,input,[data-modal-scroll]'
  const originals = node.querySelectorAll(scrollers)
  copy.querySelectorAll(scrollers).forEach((child, i) => {
    child.scrollTop = originals[i].scrollTop
    child.scrollLeft = originals[i].scrollLeft
  })
  const duration = modal ? 130 : 110
  copy.animate([{ translate: '0 0' }, { translate: '0 4px' }], {
    duration,
    easing: 'ease-in',
    fill: 'both'
  })
  const fade = shell.animate([{ opacity: shell.style.opacity || '1' }, { opacity: 0 }], {
    duration,
    easing: 'ease-out',
    fill: 'both'
  })
  fade.oncancel = fade.onfinish = discard
}

export function openModal(node: HTMLDialogElement | null) {
  if (!node) return
  dismissExit(node.ownerDocument)
  node.showModal()
}

export function closeModal(node: HTMLDialogElement | null) {
  if (!node?.open) return
  try {
    leave(node, true)
  } finally {
    node.close()
  }
}

export function batchExit(node: HTMLDivElement | null) {
  if (!node) return
  dismissExit(node.ownerDocument)
  return () => leave(node, false)
}
