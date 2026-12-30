import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

export function holdDisclosurePosition(el: HTMLElement) {
  if (el.scrollTop > 0) el.style.setProperty('--disclosure-floor', el.scrollTop + 'px')
}

// 动态表单缩小后可能容不下当前滚动偏移，仅为活动控件保留必要范围，向上滚动时归还。切换面板时重算，避免沿用旧下限。
export function useDisclosureViewport(
  ref: RefObject<HTMLElement | null>,
  pane: string | undefined
) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !pane) return
    const hold = () => holdDisclosurePosition(el)
    const release = () => {
      const floor = parseFloat(el.style.getPropertyValue('--disclosure-floor'))
      if (el.scrollTop < floor) {
        if (el.scrollTop > 0) hold()
        else el.style.removeProperty('--disclosure-floor')
      }
    }
    // 仅对挂载时已存在的内容抑制入场。切换标签时嵌套面板无需重复展开。
    el.dataset.disclosureViewport = 'initial'
    el.getBoundingClientRect()
    el.dataset.disclosureViewport = 'ready'
    el.addEventListener('click', hold, true)
    el.addEventListener('change', hold, true)
    el.addEventListener('scroll', release)
    return () => {
      el.removeEventListener('click', hold, true)
      el.removeEventListener('change', hold, true)
      el.removeEventListener('scroll', release)
      el.style.removeProperty('--disclosure-floor')
      delete el.dataset.disclosureViewport
    }
  }, [ref, pane])
}

export function DisclosureLabel({
  expanded,
  more,
  less
}: {
  expanded: boolean
  more: string
  less: string
}) {
  return (
    <span className="disclosure-label">
      <span aria-hidden={expanded}>{more}</span>
      <span aria-hidden={!expanded}>{less}</span>
    </span>
  )
}

type RevealProps = {
  children: ReactNode
  mode?: 'block' | 'inline' | 'face' | 'overlay' | 'details'
  className?: string
  keepTriggerVisible?: boolean
}

export function Disclosure({ children }: Pick<RevealProps, 'children'>) {
  return <Reveal mode="details">{children}</Reveal>
}

// 旧内容只保留到退场结束。新状态提交后立即禁止旧内容的键盘、指针和无障碍导航。
export function Reveal({
  children,
  mode = 'block',
  className = '',
  keepTriggerVisible = false
}: RevealProps) {
  const open = !!children
  const last = useRef<ReactNode>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  const [mounted, keep] = useState(open)
  useLayoutEffect(() => {
    if (open) last.current = children
  }, [children, open])
  useLayoutEffect(() => {
    const el = wrapper.current
    if (!el) return
    if (open) keep(true)
    if (open && mode !== 'details' && !keepTriggerVisible) return
    const trigger = document.activeElement
    const group = el.parentElement
    // 有些分组用单独的容器保持 aria-controls 有效，按钮位于容器外。
    if (open) {
      if (!group || group.matches('details') || !(trigger instanceof HTMLElement)) return
      const controls = keepTriggerVisible && group.id && trigger.getAttribute('aria-controls') === group.id
      if (!group.contains(trigger) && !controls) return
    }
    let current = true
    let frame = 0
    // 仅在用户未接管滚动和焦点期间校正位置，避免展开结束又把视口拉回旧目标。
    const input = open ? new AbortController() : undefined
    if (input) {
      const cancel = () => input.abort()
      for (const event of ['wheel', 'pointerdown', 'touchstart', 'keydown', 'focusin'])
        window.addEventListener(event, cancel, { capture: true, passive: true, signal: input.signal })
    }
    const settle = () => {
      if (!current || input?.signal.aborted) return
      if (!open) {
        last.current = null
        keep(false)
      } else if (document.activeElement === trigger) {
        if (keepTriggerVisible && trigger instanceof HTMLElement && !el.contains(trigger)) {
          // 末行展开可能改变虚拟占位及最大滚动偏移。首帧仍可能对应折叠列表，布局后仅校正实际裁切。
          let parent: HTMLElement | null = el.parentElement
          while (parent && !/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY))
            parent = parent.parentElement
          const viewport = parent
          if (!viewport) return input?.abort()
          let remaining = 4
          const check = () => {
            if (!current || input?.signal.aborted || document.activeElement !== trigger || !trigger.isConnected)
              return input?.abort()
            const box = trigger.getBoundingClientRect()
            const bounds = viewport.getBoundingClientRect()
            const style = getComputedStyle(viewport)
            const top = bounds.top + (parseFloat(style.scrollPaddingTop) || 0)
            const bottom = bounds.bottom - (parseFloat(style.scrollPaddingBottom) || 0)
            if (bottom - top < box.height) return input?.abort()
            const delta =
              box.top < top
                ? Math.floor(box.top - top)
                : box.bottom > bottom
                  ? Math.ceil(box.bottom - bottom)
                  : 0
            if (delta) viewport.scrollBy({ top: delta, behavior: 'instant' })
            if (--remaining) frame = requestAnimationFrame(check)
            else input?.abort()
          }
          frame = requestAnimationFrame(check)
          return
        } else el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
      input?.abort()
    }
    // 不等待子级加载动画，过渡取消或反向也视为本次结束。
    const pending = el.getAnimations().filter((a) => a instanceof CSSTransition)
    if (open && !pending.length) {
      // 关闭动效时等父组件提交行高测量再滚动。
      frame = requestAnimationFrame(settle)
    } else if (pending.length) void Promise.allSettled(pending.map((a) => a.finished)).then(settle)
    else settle()
    return () => {
      current = false
      input?.abort()
      cancelAnimationFrame(frame)
    }
  }, [open, mode, keepTriggerVisible])
  if (!open && !mounted) return null
  const Tag = mode === 'inline' ? 'span' : 'div'
  const base = mode === 'details' ? 'disclosure' : 'reveal-' + mode
  return (
    <Tag
      className={className ? base + ' ' + className : base}
      ref={wrapper}
      inert={!open}
      aria-hidden={!open}
    >
      {open ? children : last.current}
    </Tag>
  )
}

// 两组内容共用一格，仅在换行不同时插值高度，反向从当前帧开始。
export function ActionSwitch({
  selected,
  className,
  children
}: {
  selected: boolean
  className: string
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const resize = useRef<Animation | undefined>(undefined)
  useLayoutEffect(() => () => resize.current?.cancel(), [])
  useLayoutEffect(() => {
    const el = box.current!
    const from = el.querySelector<HTMLElement>(':scope > [inert]')
    const to = el.querySelector<HTMLElement>(':scope > :not([inert])')
    if (!from || !to) return
    const start = resize.current?.playState === 'running' ? el.offsetHeight : from.offsetHeight
    resize.current?.cancel()
    const end = to.offsetHeight
    if (start === end) return
    const motion = from
      .getAnimations()
      .find((a) => a instanceof CSSTransition && a.transitionProperty === 'translate')
    if (!motion?.effect) return
    resize.current = el.animate([{ height: start + 'px' }, { height: end + 'px' }], {
      duration: motion.effect.getTiming().duration,
      easing: getComputedStyle(el).getPropertyValue('--ease-out')
    })
  }, [selected])
  return (
    <div className="action-switch" ref={box} data-selected={selected}>
      <Reveal mode="face" className={className}>
        {!selected && children}
      </Reveal>
      <Reveal mode="face" className={className}>
        {selected && children}
      </Reveal>
    </div>
  )
}
