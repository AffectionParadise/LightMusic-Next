import { reducedMotion } from './DialogLayer'
import { watchDisplayLayout } from './displayLayout'

type Point = { x: number; y: number; origin?: HTMLElement }

export type MenuAnchor = HTMLElement | Point

const clamp = (value: number, max: number) => Math.max(8, Math.min(max - 8, value))

export type MenuAlign = 'start' | 'center' | 'end'

export function place(el: HTMLElement, anchor: MenuAnchor, nested = false, align: MenuAlign = 'center') {
  // 读取未经过入场缩放的分数边框盒，避免贴边对齐和子菜单翻向由取整决定。
  const size = getComputedStyle(el)
  const rect = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : null
  if (nested && rect) {
    const parent = anchor instanceof HTMLElement && anchor.closest('.popup-menu')
    const box = parent ? parent.getBoundingClientRect() : rect
    const right = box.right + 4
    const gap = Math.max(box.left, innerWidth - box.right) - 12
    // 两个面板无法并排时允许覆盖父级边缘，避免将命令挤到图标宽度。
    el.style.maxWidth = Math.min(innerWidth - 16, Math.max(208, gap)) + 'px'
    const width = parseFloat(size.width)
    const flip = right + width + 8 > innerWidth && box.left > innerWidth - box.right
    el.style.left = clamp(flip ? box.left - width - 4 : right, innerWidth - width) + 'px'
    el.style.top = clamp(rect.top - 6, innerHeight - parseFloat(size.height)) + 'px'
    el.style.setProperty('--slide', '0px')
    return
  }
  const w = parseFloat(size.width),
    h = parseFloat(size.height)
  const { x, y } =
    anchor instanceof HTMLElement ? { x: rect!.left + rect!.width / 2, y: rect!.bottom + 6 } : anchor
  const top = y + h + 8 > innerHeight && (rect?.top ?? y) > innerHeight - y
  const left = rect ? (align === 'start' ? rect.left : align === 'end' ? rect.right - w : x - w / 2) : x
  el.style.left = clamp(left, innerWidth - w) + 'px'
  el.style.top = clamp(top ? (rect?.top ?? y) - h - 6 : y, innerHeight - h) + 'px'
  el.style.setProperty('--slide', top ? '6px' : '-6px')
}

const exits = new Map<HTMLElement, { anchor: MenuAnchor; discard: () => void }>()

// 同一按钮在退场中重开时，沿用上一帧姿态。换菜单、换落点或重新右击时不复用旧表面。
export function resumeMenu(el: HTMLElement, anchor: MenuAnchor) {
  for (const [copy, exit] of exits) {
    if (anchor instanceof HTMLElement && exit.anchor === anchor && copy.isConnected &&
        copy.parentElement === el.parentElement && copy.ariaLabel === el.ariaLabel &&
        copy.style.top === el.style.top && copy.style.left === el.style.left) {
      const enter = el.getAnimations().find((a) => a instanceof CSSAnimation && a.animationName === 'popup-in')
      if (enter?.effect instanceof KeyframeEffect) {
        const { opacity, translate, scale } = getComputedStyle(copy)
        enter.effect.setKeyframes([{ opacity, translate, scale }, { opacity: 1, translate: '0 0', scale: 1 }])
      }
    }
    exit.discard()
  }
}

// 只留下不可交互的视觉副本，立即归还焦点与事件处理权。
export function fadeMenu(el: HTMLElement, anchor: MenuAnchor) {
  if (reducedMotion.matches || !el.isConnected || el.closest('.reduce,.still-overlays') ||
      (!el.classList.contains('child-menu') && document.querySelectorAll('.popup-menu:not(.child-menu)').length > 1)) return
  // 调整大小本身可能关闭右键菜单。
  const rect = el.getBoundingClientRect()
  if (rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight) return
  const { opacity, translate, scale, width, height } = getComputedStyle(el)
  const copy = el.cloneNode(true) as HTMLElement
  // 克隆节点不继承网页动画当前进度。
  if (copy.hasAttribute('data-dialog-blend')) {
    delete copy.dataset.dialogBlend
    copy.style.backgroundImage = getComputedStyle(el).backgroundImage
  }
  copy.classList.replace('popup-menu', 'menu-exit')
  // 下载等菜单的尺寸约束仅匹配交互态。副本保持当前滚动视口，避免退出瞬间重新换行。
  Object.assign(copy.style, { width, height, maxWidth: width, maxHeight: height })
  copy.querySelector('.menu-highlight')?.remove()
  copy.inert = true
  copy.removeAttribute('role')
  copy.setAttribute('aria-hidden', 'true')
  el.after(copy)
  copy.scrollTop = el.scrollTop
  copy.scrollLeft = el.scrollLeft
  const y = Math.sign(parseFloat(el.style.getPropertyValue('--slide'))) * 4
  const anim = copy.animate(
    [
      { opacity, translate, scale },
      { opacity: 0, translate: '0 ' + y + 'px', scale: 1 }
    ],
    { duration: 130, easing: 'ease-out', fill: 'forwards' }
  )
  const discard = () => {
    exits.delete(copy)
    stop()
    anim.onfinish = anim.oncancel = null
    anim.cancel()
    copy.remove()
  }
  exits.set(copy, { anchor, discard })
  const stop = watchDisplayLayout(discard)
  anim.onfinish = anim.oncancel = discard
}
