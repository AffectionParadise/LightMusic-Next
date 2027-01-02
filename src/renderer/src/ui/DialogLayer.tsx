import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import { watchDisplayLayout, type DisplayChange } from './displayLayout'

const Closing = createContext(false)
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
export function useLayerClosing() {
  return useContext(Closing)
}

// 保留原表面、滚动位置和画布直至退出完成，立即释放焦点、指针输入及焦点约束。
export function Layer({
  children,
  portal,
  fullscreen,
  fadeOnly,
  cssTransition
}: {
  children: ReactNode
  portal?: boolean
  fullscreen?: boolean
  fadeOnly?: boolean
  /** 图层禁用交互后由表面自行反转过渡。 */
  cssTransition?: boolean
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
  const resume = useRef<(() => void) | undefined>(undefined)
  const shell = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(visible)
  useLayoutEffect(() => {
    if (visible) last.current = children
  }, [visible, children])
  useLayoutEffect(() => {
    if (visible) {
      resume.current?.()
      resume.current = undefined
      setMounted(true)
      return
    }
    if (!mounted) return
    const finish = () => {
      last.current = null
      setMounted(false)
    }
    const surface = shell.current?.firstElementChild
    if (!surface || reducedMotion.matches || surface.closest('.reduce,.still-overlays')) return finish()
    if (cssTransition) {
      // 保留表面直至过渡结束。重开时样式从当前帧反向，仅取消本次待执行卸载。
      const pending = surface.getAnimations().filter((a) => a instanceof CSSTransition)
      if (!pending.length) return finish()
      let closing = true
      void Promise.allSettled(pending.map((a) => a.finished)).then(() => {
        if (closing) finish()
      })
      return () => { closing = false }
    }
    const panel = surface.querySelector(':scope > [role="dialog"]')
    const comments = surface.matches('.comment-backdrop')
    const timing: KeyframeAnimationOptions = {
      duration: comments ? 95 : fadeOnly ? 200 : 145,
      easing: 'ease-in',
      fill: 'forwards'
    }
    // 退出前先记录两段入场动画，避免继承实时入场透明度使半开的队列重新变亮。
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
    let completed = false
    fade.onfinish = () => {
      completed = true
      finish()
    }
    return () => {
      fade.onfinish = null
      if (!completed && surface.isConnected) {
        // 重开同层时取消退场，保留屏幕当前帧及退场下方未完成的入场状态。
        const opacity = getComputedStyle(surface).opacity
        const pose = { translate: css.translate, scale: css.scale, ...(panel && { opacity: css.opacity }) }
        resume.current = () => {
          if (
            reducedMotion.matches ||
            surface !== shell.current?.firstElementChild ||
            !surface.contains(target) ||
            surface.closest('.reduce,.still-overlays')
          ) return
          // 空白末关键帧跟随实时样式终点。
          const options = { duration: timing.duration, easing: 'ease-out' }
          surface.animate([{ opacity }, {}], options)
          if (slide) target.animate([pose, {}], options)
        }
      }
      fade.cancel()
      slide?.cancel()
    }
  }, [visible, mounted, fadeOnly, cssTransition])
  if (!visible && !mounted) return null
  const layer = (
    <Closing.Provider value={!visible}>
      <div
        ref={shell}
        className="popup-layer"
        inert={!visible}
        aria-hidden={!visible || undefined}
        onKeyDownCapture={(e) => {
          // 长按一次 Esc 只关闭当前层，不让重复按键落到刚恢复的父窗口。
          if (e.key === 'Escape' && e.repeat) {
            e.stopPropagation()
            e.preventDefault()
          }
        }}
        onMouseDownCapture={event => {
          // 遮罩在按下时关窗，阻止浏览器随后把已归还的焦点移到文档。
          const target = event.target
          if (target instanceof HTMLElement && target.parentElement === event.currentTarget &&
              target.classList.contains('backdrop')) event.preventDefault()
        }}
      >
        {visible ? children : last.current}
      </div>
    </Closing.Provider>
  )
  if (host) return createPortal(layer, host)
  return portal ? createPortal(layer, document.querySelector('main')!) : layer
}

const focusable =
  'button:enabled,input:enabled,select:enabled,textarea:enabled,summary,[tabindex="0"],a[href]'
// 观察自然尺寸。缩放动画不改变布局与测量，即使菜单在过渡中更换内容。
export function watchSize(el: HTMLElement, place?: () => void, onDisplay?: (reason: DisplayChange) => void) {
  let last: { width: number; height: number; x: number; y: number; vw: number; vh: number } | undefined
  let motion: Animation | undefined
  let start = { sx: 1, sy: 1, dx: 0, dy: 0 }
  let resizing = 0
  // 仅锚点移动时不会触发尺寸观察。视口变化后旧动画的平移也必须立即失效。
  const resize = (reason?: DisplayChange) => {
    // 第二次桌面恢复可能晚于用户新打开的面板。锚点和视口未动时保留新内容的尺寸过渡。
    if (reason === 'desktop-recovered' && motion?.playState === 'running' &&
        last?.vw === innerWidth && last.vh === innerHeight) {
      const { left, top } = el.style
      onDisplay?.(reason)
      if (left === el.style.left && top === el.style.top) return
      motion.cancel()
    } else {
      motion?.cancel()
      if (reason) onDisplay?.(reason)
    }
    cancelAnimationFrame(resizing)
    resizing = requestAnimationFrame(() => {
      resizing = 0
      if (!last) return
      // 位置变化不会通知尺寸观察器，重新记录落点。尺寸同时变化时留给观察器统一处理。
      const box = el.getBoundingClientRect()
      if (Math.abs(box.width - last.width) > 0.1 || Math.abs(box.height - last.height) > 0.1) return
      last = { ...last, x: box.left + box.width / 2, y: box.top + box.height / 2, vw: innerWidth, vh: innerHeight }
    })
  }
  const observer = new ResizeObserver(([entry]) => {
    place?.()
    const old = last
    const { inlineSize: width, blockSize: height } = entry.borderBoxSize[0]
    // 取上次动画此刻实际显示的边框。进度已包含缓动，不能从上次目标尺寸重新起步。
    const remaining = 1 - (motion?.effect?.getComputedTiming().progress ?? 1)
    const dx = start.dx * remaining, dy = start.dy * remaining
    const box = el.getBoundingClientRect()
    const x = place ? parseFloat(el.style.left) + width / 2 : box.left + box.width / 2 - dx
    const y = place ? parseFloat(el.style.top) + height / 2 : box.top + box.height / 2 - dy
    last = { width, height, x, y, vw: innerWidth, vh: innerHeight }
    // 每次拖动都重播弹窗缩放会让手柄偏离指针。
    if (el.querySelector('textarea[data-resizing]')) {
      motion?.cancel()
      return
    }
    // 视口变化可能在绘制前多次报告尺寸。队列也会在父级变化后重算锚点和最大高度，这些都属于同一次重排，无需内容过渡。
    if (old && (old.vw !== innerWidth || old.vh !== innerHeight)) resize()
    if (
      resizing ||
      reducedMotion.matches ||
      !old ||
      !width ||
      !height ||
      !old.width ||
      !old.height ||
      // 自身作为展开视口的弹窗已同步动画高度和偏移，额外缩放会移动控件。
      el.hasAttribute('data-disclosure-viewport') ||
      el.closest('.reduce,.still-overlays,[inert]')
    )
      return
    if (Math.abs(old.width - width) + Math.abs(old.height - height) < 3) return
    // 段落展开已用布局动画，逐帧缩放整个弹窗会反复重启尺寸动画。
    if (
      (!place || el.querySelector('.reveal-block')) &&
      width === old.width &&
      el.getAnimations({ subtree: true }).some((animation) => {
        if (!(animation instanceof CSSTransition)) return false
        if (['height', 'block-size'].includes(animation.transitionProperty)) return true
        // Chromium 仅公开摘要箭头，不公开原生详情槽位。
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
    // 大幅变化按视图切换处理，展开时限制文字变形。
    const ratio = (n: number) => Math.max(0.84, Math.min(1.16, n))
    const delta = (n: number) => Math.min(30, Math.max(-30, n))
    start = {
      sx: ratio(old.width * (1 + (start.sx - 1) * remaining) / width),
      sy: ratio(old.height * (1 + (start.sy - 1) * remaining) / height),
      dx: delta(old.x + dx - x),
      dy: delta(old.y + dy - y)
    }
    motion?.cancel()
    motion = el.animate(
      [
        {
          // 尺寸补偿以中心计算。仅在此段过渡中统一原点，保留队列和工具面板的角落进退场。
          transformOrigin: 'center',
          scale: start.sx + ' ' + start.sy,
          translate: start.dx + 'px ' + start.dy + 'px'
        },
        { transformOrigin: 'center', scale: '1 1', translate: '0 0' }
      ],
      { duration: 190, easing: 'cubic-bezier(.2,.75,.22,1)' }
    )
  })
  observer.observe(el, { box: 'border-box' })
  const stop = watchDisplayLayout(resize, !!onDisplay)
  return () => {
    stop()
    observer.disconnect()
    cancelAnimationFrame(resizing)
    motion?.cancel()
  }
}

// 模态弹窗和临时队列共用焦点边界。
// 弹出菜单会卸载，子窗口也可能自动聚焦输入框。按对话框记住最近的实际操作控件。
const dialogTriggers = new WeakMap<HTMLElement, HTMLElement>()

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
        'main > :is(header,footer,.library-wrap,.playpage,.folia,.folia-launch):not([inert]), :is(main,:fullscreen) > .popup-layer:not([inert]) > .backdrop:not([inert])'
      )
    ].filter((node) => !node.contains(el))
    const parent = behind.find(node => node.matches('.backdrop'))?.querySelector<HTMLElement>('[role="dialog"]')
    for (const item of behind) item.inert = true
    // 缩放会改变滚动容器和前面各行的高度，浏览器保留焦点却不会重新定位。
    // 只在视口重排、键盘定位或子弹层归还焦点时校正，不跟随普通滚动或内容增删。
    const reveal = () => {
      const target = document.activeElement
      if (!(target instanceof HTMLElement) || target === el || !el.contains(target) || target.closest('[inert]')) return
      target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    }
    // 矮列表切换回顶占位后还会换行。使用布局后的视口尺寸，不能在 resize 事件里按旧行高定位。
    let resizedBehind = false
    const viewport = new ResizeObserver(() => {
      // 子弹层打开时父层不可操作，等归还焦点后再校正。鼠标关闭不会触发 :focus-visible。
      resizedBehind = !!el.closest('[inert]')
      if (!resizedBehind) reveal()
    })
    viewport.observe(document.documentElement)
    let revealFrame = 0
    const cancelReveal = () => cancelAnimationFrame(revealFrame)
    const remember = (event: FocusEvent) => {
      const restorePosition = resizedBehind
      resizedBehind = false
      if (!(event.target instanceof HTMLElement) || event.target === el) return
      dialogTriggers.set(el, event.target)
      cancelReveal()
      if (restorePosition || event.target.matches('textarea, :focus-visible')) {
        revealFrame = requestAnimationFrame(() => {
          if (event.target === document.activeElement) reveal()
        })
      }
    }
    el.addEventListener('wheel', cancelReveal, { capture: true, passive: true })
    el.addEventListener('focusin', remember)
    function trap(e: KeyboardEvent) {
      if (e.key !== 'Tab' || el?.closest('[inert]') || document.querySelector('.popup-menu,dialog:modal')) return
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
      cancelReveal()
      viewport.disconnect()
      el.removeEventListener('wheel', cancelReveal, true)
      document.removeEventListener('keydown', trap)
      el.removeEventListener('focusin', remember)
      for (const item of behind) item.inert = false
      function restore(node?: HTMLElement | null) {
        if (!node?.isConnected || node === document.body || el?.contains(node) ||
            node.closest('[inert],[hidden]') || (parent && !parent.contains(node))) return false
        node.focus({ preventScroll: true })
        return document.activeElement === node
      }
      if (restore(last) || (parent && restore(dialogTriggers.get(parent)))) return
      if (fallback) {
        for (const node of (parent ?? document).querySelectorAll<HTMLElement>(fallback)) {
          if (restore(node)) return
        }
      }
      restore(parent)
    }
  }, [key, closing, fallback])
  return ref
}
