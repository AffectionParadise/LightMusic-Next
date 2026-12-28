import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import type { LucideIcon } from 'lucide-react'
import { Icon, type IconName } from './Controls'
import { bindMenuHighlight } from './menuHighlight'
import { compositionKey, editingShortcut } from '../../../shared/keys'
import { listPrimary } from './listKeys'
import { reducedMotion, watchSize } from './DialogLayer'
export { useLayerClosing, Layer, useDialogFocus } from './DialogLayer'

type Point = { x: number; y: number; origin?: HTMLElement }
export type MenuAnchor = HTMLElement | Point
// 每条消息仅选择一次停靠边，避免无关弹窗开关让提示横跨窗口移动。
export function useToastAnchor(message: unknown) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node || message == null) return
    node.toggleAttribute('data-above-dialog', !!document.querySelector('.popup-layer:not([inert]) > .backdrop'))
  }, [message])
  return ref
}

const clamp = (value: number, max: number) => Math.max(8, Math.min(max - 8, value))

type MenuAlign = 'start' | 'center' | 'end'
function place(el: HTMLElement, anchor: MenuAnchor, nested = false, align: MenuAlign = 'center') {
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
function fadeMenu(el: HTMLElement) {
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

// 同级项共用已展开分支和停留计时器，旧触发项的关闭计时不能影响新子菜单。
const Branch = createContext<{
  child: HTMLButtonElement | null
  choose: (trigger: HTMLButtonElement | null, delay?: number) => void
} | null>(null)

// 子菜单在独立传送门渲染。失焦或两层同时关闭时，即使焦点仍在子菜单也要恢复父级触发按钮。
const menuParents = new WeakMap<Element, Element>()

// 各级子菜单使用独立传送门。孙级按下或滚轮操作不能在点击到达前关闭祖先菜单。
function inMenuBranch(menu: Element, target: Element) {
  let owner: Element | null = target.closest('.popup-menu')
  while (owner) {
    if (owner === menu) return true
    owner = menuParents.get(owner) ?? null
  }
  return false
}

// 与共享高亮共用菜单相对坐标，从双按钮行进入三列网格时不跳至对边。
function gridNeighbor(items: HTMLButtonElement[], item: HTMLButtonElement, key: string) {
  const i = items.indexOf(item)
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const next = items[i + (key === 'ArrowLeft' ? -1 : 1)]
    return next?.offsetTop === item.offsetTop ? next : item
  }
  const step = key === 'ArrowUp' ? -1 : 1
  const center = (b: HTMLButtonElement) => b.offsetLeft + b.offsetWidth / 2
  const distance = (b: HTMLButtonElement) => Math.abs(center(b) - center(item))
  for (let n = 1; n < items.length; n++) {
    const next = items[(i + n * step + items.length) % items.length]
    if (next.offsetTop === item.offsetTop) continue
    return items
      .filter((b) => b.offsetTop === next.offsetTop)
      .reduce((a, b) => (distance(b) < distance(a) ? b : a))
  }
  return item
}

type Props = {
  anchor: MenuAnchor
  label: string
  close: () => void
  children: ReactNode
  cls?: string
  align?: MenuAlign
  initialFocus?: 'first' | 'checked' | 'pointer'
}
export function PopupMenu({ anchor, label, close, children, cls = '', align, initialFocus = 'checked' }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [child, setChild] = useState<HTMLButtonElement | null>(null)
  const pending = useRef<{ item: HTMLButtonElement | null; timer: number } | null>(null)
  function cancel() {
    if (pending.current) clearTimeout(pending.current.timer)
    pending.current = null
  }
  function choose(item: HTMLButtonElement | null, delay = 0) {
    if (delay && pending.current?.item === item) return
    cancel()
    if (!delay) return setChild(item)
    const timer = window.setTimeout(() => {
      pending.current = null
      setChild(item?.isConnected ? item : null)
    }, delay)
    pending.current = { item, timer }
  }
  const dismiss = useRef(close)
  dismiss.current = close
  const origin = anchor instanceof HTMLElement ? anchor : anchor.origin
  useLayoutEffect(() => {
    if (origin && (!origin.isConnected || origin.closest('[hidden],[inert],[data-hidden=true]'))) dismiss.current()
  })
  useLayoutEffect(() => {
    const el = ref.current!
    document.querySelectorAll('.menu-exit').forEach((copy) => copy.remove())
    const items = () =>
      Array.from(el.querySelectorAll<HTMLButtonElement>('button:enabled')).filter((x) => x.offsetHeight)
    const trigger = anchor instanceof HTMLElement ? anchor : anchor.origin ?? (document.activeElement as HTMLElement)
    const nested = el.classList.contains('child-menu')
    const parent = nested && trigger?.closest('.popup-menu')
    if (parent) menuParents.set(el, parent)
    const exit = () => dismiss.current()
    const position = () => place(el, anchor, nested, align)
    const width = innerWidth, height = innerHeight
    function resize() {
      // 光标坐标无法跟随重排，按钮则可重新测量。
      if (nested || (!(anchor instanceof HTMLElement) && (width !== innerWidth || height !== innerHeight)) ||
          (origin && !origin.getClientRects().length)) exit()
      else {
        position()
        // 静止指针可能在重排中清除高亮，标签换行后仍须保证聚焦命令可达。
        el.querySelector(':focus')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    // 仅跟踪原始滚动链。焦点引起的滚动可能早于事件结束，菜单自身也能滚动。
    const offsets = new Map<Element, [number, number]>()
    if (!nested) {
      for (let node: HTMLElement | null = origin ?? trigger; node; node = node.parentElement) {
        offsets.set(node, [node.scrollLeft, node.scrollTop])
      }
    }
    function scrolled(e: Event) {
      const node = e.target === document ? document.scrollingElement : e.target
      if (!(node instanceof Element)) return
      const start = offsets.get(node)
      if (start && (node.scrollLeft !== start[0] || node.scrollTop !== start[1])) exit()
    }
    const unwatch = watchSize(el, position)
    position()
    // 新原生窗口尚无指针输入方式。先获得实际焦点再跟踪高亮，避免出现虚假选中。
    if (initialFocus === 'pointer') {
      el.setAttribute('data-pointing', '')
      items()[0]?.focus({ preventScroll: true })
    }
    const highlight = bindMenuHighlight(el)
    const focus = (item?: HTMLButtonElement, initial = false) => {
      if (!item) return
      const top = el.scrollTop
      item.focus({ preventScroll: true })
      item.scrollIntoView({ block: 'nearest' })
      if (!initial || item.matches(':focus-visible')) highlight.keyboard(item, top !== el.scrollTop)
    }
    const all = items()
    if (initialFocus !== 'pointer')
      focus(initialFocus === 'first' ? all[0] : all.find((x) => x.getAttribute('aria-checked') === 'true') ?? all[0], true)
    function outside(e: Event) {
      const node = e.target as Node
      if (node instanceof Element && inMenuBranch(el, node)) return
      if (!el.contains(node) && (!(anchor instanceof HTMLElement) || !anchor.contains(node))) exit()
    }
    function dismissForContext(e: MouseEvent) {
      // 单击通常切换自身菜单，右击改为打开行菜单。
      if (anchor instanceof HTMLElement && anchor.contains(e.target as Node)) exit()
    }
    function navigate(e: KeyboardEvent) {
      if (compositionKey(e)) return
      const owner = e.target instanceof Element && e.target.closest('.popup-menu')
      if (owner ? owner !== el : Array.from(document.querySelectorAll('.popup-menu')).at(-1) !== el) return
      // 原生全选会在菜单后方留下覆盖整个文档的文字选区。
      if (listPrimary(e) && e.key.toLowerCase() === 'a' && !editingShortcut(e)) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (e.key === 'Escape' || e.key === 'Tab' || (nested && e.key === 'ArrowLeft')) {
        e.preventDefault()
        e.stopPropagation()
        exit()
        return
      }
      const item = document.activeElement
      if (item instanceof HTMLButtonElement && item.closest('[data-menu-grid]') && e.key.startsWith('Arrow')) {
        e.preventDefault()
        e.stopPropagation()
        choose(null)
        focus(gridNeighbor(items(), item, e.key))
        return
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        e.stopPropagation()
        cancel()
        if (e.key === 'ArrowRight')
          el.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]:focus')?.click()
        return
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      choose(null)
      const list = items(),
        n = list.length
      const i = list.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key.startsWith('Page')) {
        const step = Math.max(1, Math.floor(el.clientHeight / (list[i]?.offsetHeight || 36)) - 1)
        focus(list[Math.max(0, Math.min(n - 1, i + (e.key === 'PageUp' ? -step : step)))])
        return
      }
      if (!n) return
      const next = e.key === 'ArrowUp' ? (i <= 0 ? n - 1 : i - 1) : (i + 1) % n
      focus(list[e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : next])
    }
    function collapse() {
      if (!pending.current?.item?.matches(':hover')) choose(null)
    }
    el.addEventListener('scroll', collapse)
    window.addEventListener('resize', resize)
    if (!nested) {
      document.dispatchEvent(new Event('lightmusic:menu-open'))
      document.addEventListener('lightmusic:menu-open', exit)
      document.addEventListener('scroll', scrolled, true)
    }
    window.addEventListener('blur', exit)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('contextmenu', dismissForContext, true)
    document.addEventListener('wheel', outside, true)
    document.addEventListener('keydown', navigate, true)
    return () => {
      cancel()
      highlight.dispose()
      fadeMenu(el)
      el.removeEventListener('scroll', collapse)
      unwatch()
      window.removeEventListener('resize', resize)
      document.removeEventListener('lightmusic:menu-open', exit)
      document.removeEventListener('scroll', scrolled, true)
      window.removeEventListener('blur', exit)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('contextmenu', dismissForContext, true)
      document.removeEventListener('wheel', outside, true)
      document.removeEventListener('keydown', navigate, true)
      const active = document.activeElement?.closest('.popup-menu')
      if (active && inMenuBranch(el, active) && trigger?.isConnected)
        trigger.focus({ preventScroll: true })
      menuParents.delete(el)
    }
  }, [anchor, align])
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className={'context popup-menu ' + cls}
      onWheel={(e) => e.stopPropagation()}
      onClickCapture={(e) => {
        // 导航会同步记录焦点，执行命令前先恢复目标项。
        if (origin?.isConnected && !origin.closest('.popup-menu') &&
            (e.target as Element).closest('button:enabled:not([data-keep])'))
          origin.focus({ preventScroll: true })
      }}
      onClick={(e) => {
        e.stopPropagation()
        if ((e.target as Element).closest('button:enabled:not([data-keep])')) close()
      }}
    >
      <i className="menu-highlight" aria-hidden="true" />
      <Branch.Provider value={{ child, choose }}>{children}</Branch.Provider>
    </div>,
    document.fullscreenElement || document.querySelector('main')!
  )
}

// 子菜单通过传送门置于可滚动父级外，短暂宽限允许指针跨越间隙或斜移至远处条目。
export function Submenu({
  label,
  icon = 'add',
  children
}: {
  label: string
  icon?: IconName
  children: ReactNode
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const { child, choose } = useContext(Branch)!
  const visible = child !== null && child === trigger.current
  return (
    <div
      className="submenu-anchor"
      onPointerEnter={(e) => {
        // 键盘滚动也可能在静止鼠标下触发进入事件，仅在触发按钮上实际移动才开始停留计时。
        if (visible && e.pointerType === 'mouse') choose(trigger.current)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') choose(null, 250)
      }}
    >
      <button
        ref={trigger}
        role="menuitem"
        data-keep
        aria-haspopup="menu"
        aria-expanded={visible}
        onPointerMove={(e) => {
          if (!visible && e.pointerType === 'mouse') choose(trigger.current, 130)
        }}
        onClick={() => choose(trigger.current)}
      >
        <Icon name={icon} />
        <span>{label}</span>
        <Icon name="submenuMore" />
      </button>
      {visible && trigger.current && (
        <PopupMenu cls="child-menu" label={label} anchor={trigger.current} close={() => choose(null)}>
          {children}
        </PopupMenu>
      )}
    </div>
  )
}

export function Choice({
  icon: Glyph,
  children,
  active,
  click,
  hint,
  disabled,
  danger,
  toggle = false
}: {
  icon: IconName | LucideIcon
  children: ReactNode
  active?: boolean
  click: () => void
  hint?: string
  disabled?: boolean
  danger?: boolean
  toggle?: boolean
}) {
  return (
    <button
      role={toggle ? 'menuitemcheckbox' : active !== undefined ? 'menuitemradio' : 'menuitem'}
      aria-checked={active}
      disabled={disabled}
      className={danger ? 'recycle' : undefined}
      onClick={click}
      data-keep={toggle || undefined}
      data-tip={hint}
      aria-description={hint}
    >
      {typeof Glyph === 'string' ? <Icon name={Glyph} /> : <Glyph aria-hidden />}
      <span>{children}</span>
      {toggle ? (
        <i aria-hidden="true" className="menu-switch switch-indicator" />
      ) : (
        active && <Icon name="apply" cls="menu-check" />
      )}
    </button>
  )
}

export function MenuButton({
  title,
  hint,
  children,
  content,
  disabled,
  menuClass,
  align,
  cls = ''
}: {
  menuClass?: string
  align?: MenuAlign
  title: string
  hint?: string
  children: ReactNode
  content: ReactNode
  disabled?: boolean
  cls?: string
}) {
  const [anchor, show] = useState<HTMLElement | null>(null)
  return (
    <>
      <button
        className={'btn ' + cls + (anchor ? ' on' : '')}
        disabled={disabled}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        aria-description={hint}
        data-tip={hint ?? title}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            e.stopPropagation()
            show(e.currentTarget)
          }
        }}
        onClick={(e) => show(anchor ? null : e.currentTarget)}
      >
        {children}
      </button>
      {anchor && (
        <PopupMenu cls={menuClass} label={title} anchor={anchor} align={align} close={() => show(null)}>
          {content}
        </PopupMenu>
      )}
    </>
  )
}

export { Hints } from './Tooltip'
