import './modalMotion.css'

// 仅保留不可交互的退场画面，真实弹窗同步关闭，确认、焦点恢复和命令无需等待动画事件。新表面优先于未完成的退场。
const exits = new WeakMap<Document, () => void>()

function dismissExit(doc: Document) {
  exits.get(doc)?.()
}

// 插画可在不可交互的副本上反向播放，返回与画面同步的退场时长。
type Rewind = (source: HTMLElement, copy: HTMLElement) => number

function leave(node: HTMLElement, modal: boolean, rewind?: Rewind) {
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
  // 手动浮层绘制在原层叠上下文之上，不抢焦点、不关闭菜单，也不禁用底层文档交互。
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
  // 克隆体画布为空且禁用样式动画。仅对明确参与短退场的插图保留当前画面。
  const selector = '[data-modal-frame], [data-modal-frame="group"] > *'
  const frames = node.querySelectorAll<HTMLElement | SVGElement>(selector)
  copy.querySelectorAll<HTMLElement | SVGElement>(selector).forEach((target, i) => {
    const source = frames[i]
    if (source instanceof HTMLCanvasElement && target instanceof HTMLCanvasElement)
      target.getContext('2d')?.drawImage(source, 0, 0)
    const { transform, opacity, maskImage, translate, scale } = getComputedStyle(source)
    Object.assign(target.style, { transform, opacity, maskImage, translate, scale })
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
  // 选择器关闭后窗口宽高比可能立即改变，禁止将退出画面留在过期坐标，尤其音乐岛。
  const discard = () => {
    window.removeEventListener('resize', discard)
    if (exits.get(doc) === discard) exits.delete(doc)
    shell.remove()
  }
  exits.set(doc, discard)
  window.addEventListener('resize', discard)
  // 矮视口可能滚动弹窗本身或内部区域。克隆节点不复制这两种偏移，需手动保留退出时的可见帧。
  copy.scrollTop = node.scrollTop
  copy.scrollLeft = node.scrollLeft
  const scrollers = '.scroll,textarea,input,[data-modal-scroll]'
  const originals = node.querySelectorAll(scrollers)
  copy.querySelectorAll(scrollers).forEach((child, i) => {
    child.scrollTop = originals[i].scrollTop
    child.scrollLeft = originals[i].scrollLeft
  })
  const reverse = rewind?.(node, copy)
  const duration = modal ? 130 : 110
  if (!reverse) copy.animate([{ translate: '0 0' }, { translate: '0 4px' }], {
    duration,
    easing: 'ease-in',
    fill: 'both'
  })
  const fade = shell.animate([{ opacity: shell.style.opacity || '1' }, { opacity: 0 }], {
    // 让前景先沿入场路径收回，避免透出下层同一位置的另一张封面。
    delay: reverse ?? 0,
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

export function closeModal(node: HTMLDialogElement | null, rewind?: Rewind) {
  if (!node?.open) return
  try {
    leave(node, true, rewind)
  } finally {
    node.close()
  }
}

export function batchExit(node: HTMLDivElement | null) {
  if (!node) return
  dismissExit(node.ownerDocument)
  return () => leave(node, false)
}
