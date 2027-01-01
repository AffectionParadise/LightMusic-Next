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
import type { DisplayChange } from './displayLayout'
import { compositionKey, editingShortcut } from '../../../shared/keys'
import { listPrimary } from './listKeys'
import { menuOffset, menuScrollAction } from './menuScroll'
import { watchSize } from './DialogLayer'
import { type MenuAnchor, type MenuAlign, place, resumeMenu, fadeMenu } from './menuPlacement'
export { type MenuAnchor } from './menuPlacement'
export { useLayerClosing, Layer, useDialogFocus } from './DialogLayer'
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
function gridNeighbor(items: HTMLElement[], item: HTMLElement, key: string) {
  const i = items.indexOf(item)
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const next = items[i + (key === 'ArrowLeft' ? -1 : 1)]
    return next?.offsetTop === item.offsetTop ? next : item
  }
  const step = key === 'ArrowUp' ? -1 : 1
  const center = (b: HTMLElement) => b.offsetLeft + b.offsetWidth / 2
  const distance = (b: HTMLElement) => Math.abs(center(b) - center(item))
  for (let n = 1; n < items.length; n++) {
    const next = items[(i + n * step + items.length) % items.length]
    if (next.offsetTop === item.offsetTop) continue
    return items
      .filter((b) => b.offsetTop === next.offsetTop)
      .reduce((a, b) => (distance(b) < distance(a) ? b : a))
  }
  return item
}

function closesMenu(target: EventTarget) {
  return target instanceof Element && !target.closest('[data-menu-control]') &&
    target.closest('button:enabled:not([data-keep])')
}

type Props = {
  anchor: MenuAnchor
  label: string
  close: () => void
  children: ReactNode
  cls?: string
  align?: MenuAlign
  initialFocus?: 'first' | 'checked' | 'pointer'
  closeParentOnSelect?: boolean
}
export function PopupMenu({ anchor, label, close, children, cls = '', align, initialFocus = 'checked', closeParentOnSelect }: Props) {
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
    // 行内控件只占一个焦点停靠点，左右键操作控件，上下键仍在行间移动。
    const items = () =>
      Array.from(
        el.querySelectorAll<HTMLElement>('button:enabled, [data-menu-control] input[type=range]:enabled')
      ).filter(
        (x) => x.offsetHeight && !x.closest('[inert]') && (!x.closest('[data-menu-control]') || x.tabIndex === 0)
      )
    const trigger = anchor instanceof HTMLElement ? anchor : anchor.origin ?? (document.activeElement as HTMLElement)
    const nested = el.classList.contains('child-menu')
    const parent = nested && trigger?.closest('.popup-menu')
    if (parent) menuParents.set(el, parent)
    const exit = () => dismiss.current()
    const position = () => place(el, anchor, nested, align)
    const width = innerWidth, height = innerHeight
    let skipExit = false
    function resize(reason: DisplayChange) {
      // 第二次恢复通知可能在用户重新操作以后到达，只校正锚点，不取消新菜单和新悬停。
      const recovered = reason === 'desktop-recovered'
      const moved = reason !== 'resize' || width !== innerWidth || height !== innerHeight
      if (!recovered) {
        cancel()
        highlight.reflow()
      }
      if (
        (origin && !origin.getClientRects().length) ||
        (!recovered && (nested || (!(anchor instanceof HTMLElement) && moved)))
      ) {
        skipExit = true
        exit()
      } else if (reason !== 'desktop-paused' && (!recovered || anchor instanceof HTMLElement)) {
        position()
        // 静止指针可能在重排中清除高亮，标签换行后仍须保证聚焦命令可达。
        el.querySelector(':focus')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    // 仅跟踪原始滚动链。焦点引起的滚动可能早于事件结束，菜单自身也能滚动。
    const offsets = new Map<Element, ReturnType<typeof menuOffset>>()
    if (!nested) {
      for (let node: HTMLElement | null = origin ?? trigger; node; node = node.parentElement) {
        offsets.set(node, menuOffset(node))
      }
    }
    function scrolled(e: Event) {
      const node = e.target === document ? document.scrollingElement : e.target
      if (!(node instanceof Element)) return
      const start = offsets.get(node)
      if (!start) return
      const action = menuScrollAction(node, start)
      if (action === 'close') return exit()
      if (action === 'resize') {
        if (!origin?.isConnected) return exit()
        if (!(anchor instanceof HTMLElement)) {
          const rect = origin.getBoundingClientRect()
          if (anchor.y < rect.top || anchor.y > rect.bottom) return exit()
        }
        offsets.set(node, menuOffset(node))
        position()
      }
    }
    const unwatch = watchSize(el, position, resize)
    position()
    resumeMenu(el, anchor)
    // 新原生窗口尚无指针输入方式。先获得实际焦点再跟踪高亮，避免出现虚假选中。
    if (initialFocus === 'pointer') {
      el.setAttribute('data-pointing', '')
      items()[0]?.focus({ preventScroll: true })
    }
    const highlight = bindMenuHighlight(el)
    const focus = (item?: HTMLElement, initial = false) => {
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
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('[data-menu-control]') &&
        (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key) ||
          (e.key === 'Escape' && e.target.hasAttribute('data-dragging')))
      ) return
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
      const i = list.indexOf(document.activeElement as HTMLElement)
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
      if (!skipExit) fadeMenu(el, anchor)
      el.removeEventListener('scroll', collapse)
      unwatch()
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
        if (origin?.isConnected && !origin.closest('.popup-menu') && closesMenu(e.target))
          origin.focus({ preventScroll: true })
      }}
      onClick={(e) => {
        const commit = closesMenu(e.target)
        // 最终选择也可能关闭父菜单，Esc 和左方向键仍只关闭当前层。
        if (!commit || !closeParentOnSelect) e.stopPropagation()
        if (commit) close()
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
  closeParentOnSelect,
  children
}: {
  label: string
  icon?: IconName
  closeParentOnSelect?: boolean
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
        <PopupMenu cls="child-menu" label={label} anchor={trigger.current} close={() => choose(null)}
          closeParentOnSelect={closeParentOnSelect}>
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
