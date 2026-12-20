import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Controls'

type Point = { x: number; y: number }
type Anchor = HTMLElement | Point
const clamp = (value: number, max: number) => Math.max(8, Math.min(max - 8, value))

function place(el: HTMLElement, anchor: Anchor, nested = false) {
  const w = el.offsetWidth,
    h = el.offsetHeight
  const rect = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : null
  if (nested && rect) {
    const parent = anchor instanceof HTMLElement && anchor.closest('.popup-menu')
    const box = parent ? parent.getBoundingClientRect() : rect
    const right = box.right + 4
    const gap = Math.max(box.left, innerWidth - box.right) - 12
    el.style.maxWidth = Math.max(144, gap) + 'px'
    const width = el.offsetWidth
    const flip = right + width + 8 > innerWidth && box.left > innerWidth - box.right
    el.style.left = clamp(flip ? box.left - width - 4 : right, innerWidth - width) + 'px'
    el.style.top = clamp(rect.top - 6, innerHeight - h) + 'px'
    el.style.setProperty('--slide', '0px')
    return
  }
  const { x, y } =
    anchor instanceof HTMLElement ? { x: rect!.left + rect!.width / 2, y: rect!.bottom + 6 } : anchor
  const top = y + h + 8 > innerHeight && (rect?.top ?? y) > innerHeight - y
  el.style.left = clamp(rect ? x - w / 2 : x, innerWidth - w) + 'px'
  el.style.top = clamp(top ? (rect?.top ?? y) - h - 6 : y, innerHeight - h) + 'px'
  el.style.setProperty('--slide', top ? '6px' : '-6px')
}

const Closing = createContext(false)
export function useLayerClosing() {
  return useContext(Closing)
}

// Keep the original surface (including scroll position and canvas) until its
// exit completes. Release focus, pointer input and the tab trap immediately.
export function Layer({
  children,
  portal,
  fullscreen,
  fadeOnly
}: {
  children: ReactNode
  portal?: boolean
  fullscreen?: boolean
  fadeOnly?: boolean
}) {
  const [host, setHost] = useState(() => (fullscreen ? document.fullscreenElement : null))
  useLayoutEffect(() => {
    if (!fullscreen) return
    const update = () => setHost(document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [fullscreen])
  const visible = !!children
  const last = useRef<ReactNode>(null)
  const shell = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(visible)
  useLayoutEffect(() => {
    if (visible) last.current = children
  }, [visible, children])
  useLayoutEffect(() => {
    if (visible) {
      setMounted(true)
      return
    }
    if (!mounted) return
    const finish = () => {
      last.current = null
      setMounted(false)
    }
    const surface = shell.current?.firstElementChild
    if (!surface || surface.closest('.reduce,.still-overlays')) return finish()
    const panel = surface.querySelector(':scope > [role="dialog"]')
    const comments = surface.matches('.comment-backdrop')
    const timing: KeyframeAnimationOptions = {
      duration: comments ? 95 : fadeOnly ? 200 : 145,
      easing: 'ease-in',
      fill: 'forwards'
    }
    // Capture both entry animations before starting the exit. Inheriting
    // live opacity from popup-in would brighten a half-open queue again.
    const fade = surface.animate([{ opacity: getComputedStyle(surface).opacity }, { opacity: 0 }], timing)
    const target = panel || surface
    const css = getComputedStyle(target)
    const hold = panel ? { opacity: css.opacity } : {}
    const slide = fadeOnly
      ? undefined
      : target.animate(
          [
            { ...hold, translate: css.translate, scale: css.scale },
            {
              ...hold,
              translate: comments ? '0 3px' : surface.matches('.queue-screen') ? '12px 4px' : '0 6px',
              scale: comments ? 1 : panel ? 0.985 : 1
            }
          ],
          timing
        )
    fade.onfinish = finish
    return () => {
      fade.onfinish = null
      fade.cancel()
      slide?.cancel()
    }
  }, [visible, mounted, fadeOnly])
  if (!visible && !mounted) return null
  const layer = (
    <Closing.Provider value={!visible}>
      <div ref={shell} className="popup-layer" inert={!visible} aria-hidden={!visible || undefined}>
        {visible ? children : last.current}
      </div>
    </Closing.Provider>
  )
  if (host) return createPortal(layer, host)
  return portal ? createPortal(layer, document.querySelector('main')!) : layer
}

const focusable =
  'button:enabled,input:enabled,select:enabled,textarea:enabled,summary,[tabindex="0"],a[href]'
// Observe the natural box. Animating scale leaves layout and the observer's
// measurements alone, even when a menu changes content mid-transition.
function watchSize(el: HTMLElement, place?: () => void) {
  let last: { width: number; height: number; x: number; y: number; vw: number; vh: number } | undefined
  let motion: Animation | undefined
  const observer = new ResizeObserver(() => {
    place?.()
    const old = last
    const width = el.offsetWidth,
      height = el.offsetHeight
    const x = el.offsetLeft + width / 2,
      y = el.offsetTop + height / 2
    last = { width, height, x, y, vw: innerWidth, vh: innerHeight }
    if (
      !old ||
      !width ||
      !height ||
      !old.width ||
      !old.height ||
      old.vw !== innerWidth ||
      old.vh !== innerHeight ||
      el.closest('.reduce,.still-overlays,[inert]')
    )
      return
    if (Math.abs(old.width - width) + Math.abs(old.height - height) < 3) return
    // An expanding paragraph already animates layout. Scaling the whole dialog
    // on each frame would restart the resize animation until the text settles.
    if (
      !place &&
      width === old.width &&
      el.getAnimations({ subtree: true }).some((animation) => {
        if (!(animation instanceof CSSTransition)) return false
        if (['height', 'block-size'].includes(animation.transitionProperty)) return true
        // Chromium only exposes the summary arrow, not the native details slot.
        return (
          animation.transitionProperty === 'rotate' &&
          animation.effect instanceof KeyframeEffect &&
          animation.effect.target?.closest('summary')
        )
      })
    ) {
      motion?.cancel()
      return
    }
    // A large change is a different view. Limit text distortion during its reveal.
    const ratio = (n: number) => Math.max(0.84, Math.min(1.16, n))
    const delta = (n: number) => Math.min(30, Math.max(-30, n))
    motion?.cancel()
    motion = el.animate(
      [
        {
          scale: ratio(old.width / width) + ' ' + ratio(old.height / height),
          translate: delta(old.x - x) + 'px ' + delta(old.y - y) + 'px'
        },
        { scale: '1 1', translate: '0 0' }
      ],
      { duration: 190, easing: 'cubic-bezier(.2,.75,.22,1)' }
    )
  })
  observer.observe(el, { box: 'border-box' })
  return () => {
    observer.disconnect()
    motion?.cancel()
  }
}

// The same focus boundary works for the modal dialogs and the temporary queue.
export function useDialogFocus<T extends HTMLElement>(key: string, fallback?: string) {
  const ref = useRef<T>(null)
  const closing = useLayerClosing()
  useLayoutEffect(() => {
    const el = ref.current
    if (el && !closing) return watchSize(el)
  }, [closing])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || closing) return
    const last = document.activeElement as HTMLElement | null
    if (!el.contains(last)) el.focus({ preventScroll: true })
    const behind = [
      ...document.querySelectorAll<HTMLElement>(
        'main > :is(header,footer,.library-wrap,.playpage,.folia):not([inert]), main > .popup-layer:not([inert]) > .backdrop:not([inert])'
      )
    ].filter((node) => !node.contains(el))
    for (const item of behind) item.inert = true
    function trap(e: KeyboardEvent) {
      if (e.key !== 'Tab' || el?.closest('[inert]') || document.querySelector('.popup-menu')) return
      const items = [...el!.querySelectorAll<HTMLElement>(focusable)].filter(
        (x) => x.tabIndex >= 0 && x.getClientRects().length && !x.closest('[inert]')
      )
      const i = items.indexOf(document.activeElement as HTMLElement)
      if (i === -1 || (e.shiftKey ? i === 0 : i === items.length - 1)) {
        e.preventDefault()
        items[e.shiftKey ? items.length - 1 : 0]?.focus()
      }
    }
    document.addEventListener('keydown', trap)
    return () => {
      document.removeEventListener('keydown', trap)
      for (const item of behind) item.inert = false
      if (last?.isConnected && !el.contains(last)) last.focus({ preventScroll: true })
      else if (fallback) document.querySelector<HTMLElement>(fallback)?.focus({ preventScroll: true })
    }
  }, [key, closing, fallback])
  return ref
}

// Leave only an inert visual copy while focus and event handlers return immediately.
function fadeMenu(el: HTMLElement) {
  if (!el.isConnected || el.closest('.reduce,.still-overlays')) return
  const copy = el.cloneNode(true) as HTMLElement
  copy.classList.replace('popup-menu', 'menu-exit')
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
  anim.onfinish = anim.oncancel = () => copy.remove()
}

type Props = { anchor: Anchor; label: string; close: () => void; children: ReactNode; cls?: string }
export function PopupMenu({ anchor, label, close, children, cls = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const dismiss = useRef(close)
  dismiss.current = close
  useLayoutEffect(() => {
    const el = ref.current!
    document.querySelectorAll('.menu-exit').forEach((copy) => copy.remove())
    const items = () =>
      Array.from(el.querySelectorAll<HTMLButtonElement>('button:enabled')).filter((x) => x.offsetHeight)
    const trigger = anchor instanceof HTMLElement ? anchor : (document.activeElement as HTMLElement)
    const nested = el.classList.contains('child-menu')
    const position = () => place(el, anchor, nested)
    const unwatch = watchSize(el, position)
    position()
    const focus = (item?: HTMLElement) => {
      item?.focus({ preventScroll: true })
      item?.scrollIntoView({ block: 'nearest' })
    }
    const all = items()
    focus(all.find((x) => x.getAttribute('aria-checked') === 'true') ?? all[0])
    const exit = () => dismiss.current()
    function outside(e: Event) {
      const node = e.target as Node
      if (!nested && node instanceof Element && node.closest('.child-menu')) return
      if (!el.contains(node) && (!(anchor instanceof HTMLElement) || !anchor.contains(node))) exit()
    }
    function navigate(e: KeyboardEvent) {
      if (e.isComposing || (!nested && document.querySelector('.popup-menu.child-menu'))) return
      if (e.key === 'Escape' || e.key === 'Tab' || (nested && e.key === 'ArrowLeft')) {
        e.preventDefault()
        e.stopPropagation()
        exit()
        return
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'ArrowRight')
          el.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]:focus')?.click()
        return
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      const list = items(),
        n = list.length
      const i = list.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key.startsWith('Page')) {
        const step = Math.max(1, Math.floor(el.clientHeight / (list[i]?.offsetHeight || 36)) - 1)
        focus(list[Math.max(0, Math.min(n - 1, i + (e.key === 'PageUp' ? -step : step)))])
        return
      }
      focus(
        list[
          e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
        ]
      )
    }
    function scroll(e: WheelEvent) {
      if (e.ctrlKey || e.deltaX || !e.deltaY || el.scrollHeight <= el.clientHeight) return
      e.preventDefault()
      el.scrollTop += e.deltaMode || Math.abs(e.deltaY) >= 40 ? Math.sign(e.deltaY) * 64 : e.deltaY
      const hit = document.elementFromPoint(e.clientX, e.clientY)
      if (hit && el.contains(hit)) highlight(hit)
    }
    el.addEventListener('wheel', scroll, { passive: false })
    window.addEventListener('resize', position)
    window.addEventListener('blur', exit)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('wheel', outside, true)
    document.addEventListener('keydown', navigate, true)
    return () => {
      fadeMenu(el)
      el.removeEventListener('wheel', scroll)
      unwatch()
      window.removeEventListener('resize', position)
      window.removeEventListener('blur', exit)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('wheel', outside, true)
      document.removeEventListener('keydown', navigate, true)
      if (el.contains(document.activeElement) && trigger?.isConnected)
        trigger.focus({ preventScroll: true })
    }
  }, [anchor])
  function clearHighlight() {
    const mark = ref.current?.firstElementChild as HTMLElement | null
    if (mark) mark.style.opacity = '0'
  }
  function highlight(node: EventTarget) {
    const b = (node as HTMLElement).closest('button')
    const el = ref.current
    if (!el || !el.contains(node as Node)) return
    if (!b || b.disabled) return clearHighlight()
    const mark = el.firstElementChild as HTMLElement
    const far =
      mark.style.opacity !== '1' ||
      !mark.offsetHeight ||
      Math.abs(b.offsetTop - mark.offsetTop) > 3 * b.offsetHeight ||
      Array.from(el.querySelectorAll('hr')).some(
        (hr) => (hr.offsetTop - b.offsetTop) * (hr.offsetTop - mark.offsetTop) < 0
      )
    mark.style.transitionDuration = far ? '0s' : ''
    mark.style.top = b.offsetTop + 'px'
    mark.style.height = b.offsetHeight + 'px'
    mark.style.opacity = '1'
  }
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className={'context popup-menu ' + cls}
      onPointerMove={(e) => highlight(e.target)}
      onFocus={(e) => {
        // Opening a menu also moves focus for keyboard navigation. A mouse
        // click must not leave the first enabled command looking selected.
        if (e.target.matches(':focus-visible')) highlight(e.target)
      }}
      onPointerLeave={clearHighlight}
      onWheel={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        if ((e.target as Element).closest('button:enabled:not([data-keep])')) close()
      }}
    >
      <i className="menu-highlight" aria-hidden="true" />
      {children}
    </div>,
    document.fullscreenElement || document.querySelector('main')!
  )
}

// Portal the second menu outside its scrollable parent. A brief grace period
// lets the pointer cross the gap or move diagonally towards a distant item.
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
  const [visible, show] = useState(false)
  const timer = useRef(0)
  function schedule(open: boolean, delay: number) {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      timer.current = 0
      show(open)
    }, delay)
  }
  function close() {
    clearTimeout(timer.current)
    timer.current = 0
    show(false)
  }
  useEffect(() => {
    const parent = trigger.current!.closest('.popup-menu')!
    // A late scroll event may arrive after the pointer has already entered
    // the trigger. Keep the dwell timer when the trigger is still under it.
    function onScroll() {
      if (timer.current && trigger.current?.matches(':hover') &&
          trigger.current.getAttribute('aria-expanded') === 'false') return
      close()
    }
    parent.addEventListener('scroll', onScroll)
    return () => {
      clearTimeout(timer.current)
      parent.removeEventListener('scroll', onScroll)
    }
  }, [])
  return (
    <div
      className="submenu-anchor"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') schedule(true, 130)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') schedule(false, 250)
      }}
    >
      <button
        ref={trigger}
        role="menuitem"
        data-keep
        aria-haspopup="menu"
        aria-expanded={visible}
        onPointerMove={(e) => {
          if (!visible && !timer.current && e.pointerType === 'mouse') schedule(true, 130)
        }}
        onClick={() => {
          clearTimeout(timer.current)
          timer.current = 0
          show(true)
        }}
      >
        <Icon name={icon} />
        <span>{label}</span>
        <Icon name="submenuMore" />
      </button>
      {visible && trigger.current && (
        <PopupMenu cls="child-menu" label={label} anchor={trigger.current} close={close}>
          {children}
        </PopupMenu>
      )}
    </div>
  )
}

export function Choice({
  icon,
  children,
  active,
  click,
  hint,
  toggle = false
}: {
  icon: IconName
  children: ReactNode
  active?: boolean
  click: () => void
  hint?: string
  toggle?: boolean
}) {
  return (
    <button
      role={toggle ? 'menuitemcheckbox' : active !== undefined ? 'menuitemradio' : 'menuitem'}
      aria-checked={active}
      onClick={click}
      data-keep={toggle || undefined}
      data-tip={hint}
      aria-description={hint}
    >
      <Icon name={icon} />
      <span>{children}</span>
      {toggle ? (
        <i aria-hidden="true" className="menu-switch" />
      ) : (
        active && <Icon name="apply" cls="menu-check" />
      )}
    </button>
  )
}

export function MenuButton({
  title,
  children,
  content,
  disabled,
  menuClass,
  cls = ''
}: {
  menuClass?: string
  title: string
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
        data-tip={title}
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
        <PopupMenu cls={menuClass} label={title} anchor={anchor} close={() => show(null)}>
          {content}
        </PopupMenu>
      )}
    </>
  )
}

// One tooltip for the whole window. Virtualized rows may disappear while the timer is pending.
export function Hints() {
  const tip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = tip.current!
    let owner: HTMLElement | null = null,
      timer = 0
    function hide(event?: Event) {
      // A scrolling settings card does not move a button in the fixed footer.
      if (event?.type === 'scroll' && event.target instanceof Element && !event.target.contains(owner))
        return
      clearTimeout(timer)
      el.hidden = true
      owner = null
    }
    function point(e: Event) {
      const source = e.target as Element
      // Options can inherit the select's hint. Keep both native pickers
      // and custom menus clear while leaving aria-description intact.
      if (source.closest('option, optgroup, select:open, .popup-menu')) return hide()
      const target = source.closest<HTMLElement>('[data-tip]')
      if (target === owner) return
      hide()
      if (
        !target ||
        target.matches(':disabled,[aria-expanded=true]') ||
        (e.type === 'focusin' && !target.matches(':focus-visible'))
      )
        return
      owner = target
      timer = window.setTimeout(
        () => {
          if (
            !target.isConnected ||
            !target.offsetWidth ||
            !target.dataset.tip ||
            target.matches('[aria-expanded=true]') ||
            document.querySelector('select:open, .popup-menu')
          )
            return
          el.textContent = target.dataset.tip
          el.hidden = false
          place(el, target)
        },
        e.type === 'focusin' ? 120 : 520
      )
    }
    document.addEventListener('pointerover', point)
    document.addEventListener('focusin', point)
    const events = ['pointerdown', 'keydown', 'scroll', 'focusout', 'blur', 'resize']
    for (const e of events) window.addEventListener(e, hide, true)
    document.documentElement.addEventListener('pointerleave', hide)
    return () => {
      hide()
      document.removeEventListener('pointerover', point)
      document.removeEventListener('focusin', point)
      for (const e of events) window.removeEventListener(e, hide, true)
      document.documentElement.removeEventListener('pointerleave', hide)
    }
  }, [])
  return <div role="tooltip" ref={tip} className="control-hint" hidden />
}
