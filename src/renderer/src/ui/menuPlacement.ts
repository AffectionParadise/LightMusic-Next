import { reducedMotion } from './DialogLayer'

type Point = { x: number; y: number; origin?: HTMLElement }

export type MenuAnchor = HTMLElement | Point

const clamp = (value: number, max: number) => Math.max(8, Math.min(max - 8, value))

export type MenuAlign = 'start' | 'center' | 'end'

export function place(el: HTMLElement, anchor: MenuAnchor, nested = false, align: MenuAlign = 'center') {
  const w = el.offsetWidth,
    h = el.offsetHeight
  const rect = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : null
  if (nested && rect) {
    const parent = anchor instanceof HTMLElement && anchor.closest('.popup-menu')
    const box = parent ? parent.getBoundingClientRect() : rect
    const right = box.right + 4
    const gap = Math.max(box.left, innerWidth - box.right) - 12
    // 两个面板无法并排时允许覆盖父级边缘，避免将命令挤到图标宽度。
    el.style.maxWidth = Math.min(innerWidth - 16, Math.max(208, gap)) + 'px'
    const width = el.offsetWidth
    const flip = right + width + 8 > innerWidth && box.left > innerWidth - box.right
    el.style.left = clamp(flip ? box.left - width - 4 : right, innerWidth - width) + 'px'
    el.style.top = clamp(rect.top - 6, innerHeight - el.offsetHeight) + 'px'
    el.style.setProperty('--slide', '0px')
    return
  }
  const { x, y } =
    anchor instanceof HTMLElement ? { x: rect!.left + rect!.width / 2, y: rect!.bottom + 6 } : anchor
  const top = y + h + 8 > innerHeight && (rect?.top ?? y) > innerHeight - y
  const left = rect ? (align === 'start' ? rect.left : align === 'end' ? rect.right - w : x - w / 2) : x
  el.style.left = clamp(left, innerWidth - w) + 'px'
  el.style.top = clamp(top ? (rect?.top ?? y) - h - 6 : y, innerHeight - h) + 'px'
  el.style.setProperty('--slide', top ? '6px' : '-6px')
}

// 只留下不可交互的视觉副本，立即归还焦点与事件处理权。
export function fadeMenu(el: HTMLElement) {
  if (reducedMotion.matches || !el.isConnected || el.closest('.reduce,.still-overlays') ||
      (!el.classList.contains('child-menu') && document.querySelectorAll('.popup-menu:not(.child-menu)').length > 1)) return
  // 调整大小本身可能关闭右键菜单。
  const rect = el.getBoundingClientRect()
  if (rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight) return
  const copy = el.cloneNode(true) as HTMLElement
  // 克隆节点不继承网页动画当前进度。
  if (copy.hasAttribute('data-dialog-blend')) {
    delete copy.dataset.dialogBlend
    copy.style.backgroundImage = getComputedStyle(el).backgroundImage
  }
  copy.classList.replace('popup-menu', 'menu-exit')
  copy.querySelector('.menu-highlight')?.remove()
  copy.inert = true
  copy.removeAttribute('role')
  copy.setAttribute('aria-hidden', 'true')
  el.after(copy)
  copy.scrollTop = el.scrollTop
  const { opacity, translate } = getComputedStyle(el)
  const y = el.style.getPropertyValue('--slide').startsWith('-') ? -4 : 4
  const anim = copy.animate(
    [
      { opacity, translate },
      { opacity: 0, translate: '0 ' + y + 'px' }
    ],
    { duration: 130, easing: 'ease-out', fill: 'forwards' }
  )
  const discard = () => {
    window.removeEventListener('resize', discard)
    copy.remove()
  }
  window.addEventListener('resize', discard)
  anim.onfinish = anim.oncancel = discard
}
