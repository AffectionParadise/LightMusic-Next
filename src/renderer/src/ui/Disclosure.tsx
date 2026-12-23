import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

export function holdDisclosurePosition(el: HTMLElement) {
  if (el.scrollTop > 0) el.style.setProperty('--disclosure-floor', el.scrollTop + 'px')
}

// Dynamic forms may shrink past the current scroll offset. Keep just enough
// scroll range for the active control, then give it back as the user scrolls up.
// Re-evaluate on pane changes so a retained dialog never inherits a previous floor.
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
    // Suppress entry only for content already present at mount. Nested panels
    // should not unfurl again when navigating between tabs.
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

// Keep the previous content just for its exit. Inert removes it from keyboard,
// pointer and accessibility navigation as soon as the new state is committed.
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
    if (open && mode !== 'details') return
    let current = true
    let frame = 0
    const settle = () => {
      if (!current) return
      if (!open) {
        last.current = null
        keep(false)
      } else if (
        el.parentElement?.contains(document.activeElement) &&
        !el.parentElement.matches('details')
      ) {
        const trigger = document.activeElement
        if (keepTriggerVisible && trigger instanceof HTMLElement && !el.contains(trigger)) {
          // Expanding the final row can change both the virtual spacer and
          // the maximum scroll offset. The first frame can still refer to
          // the collapsed list. Correct only actual clipping after layout.
          let parent: HTMLElement | null = el.parentElement
          while (parent && !/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY))
            parent = parent.parentElement
          const viewport = parent
          if (!viewport) return
          let remaining = 4
          const check = () => {
            if (!current || document.activeElement !== trigger || !trigger.isConnected) return
            const box = trigger.getBoundingClientRect()
            const bounds = viewport.getBoundingClientRect()
            const style = getComputedStyle(viewport)
            const top = bounds.top + (parseFloat(style.scrollPaddingTop) || 0)
            const bottom = bounds.bottom - (parseFloat(style.scrollPaddingBottom) || 0)
            if (bottom - top < box.height) return
            const delta =
              box.top < top
                ? Math.floor(box.top - top)
                : box.bottom > bottom
                  ? Math.ceil(box.bottom - bottom)
                  : 0
            if (delta) viewport.scrollBy({ top: delta, behavior: 'instant' })
            if (--remaining) frame = requestAnimationFrame(check)
          }
          frame = requestAnimationFrame(check)
        } else el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    // Never wait for a child spinner. Cancelling/reversing a transition also settles it.
    const pending = el.getAnimations().filter((a) => a instanceof CSSTransition)
    if (open && !pending.length) {
      // With motion off, let the parent commit row measurements before scrolling.
      frame = requestAnimationFrame(settle)
    } else if (pending.length) void Promise.allSettled(pending.map((a) => a.finished)).then(settle)
    else settle()
    return () => {
      current = false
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

// Both sets occupy the same cell. Only interpolate height if wrapping differs,
// and start a reversal from the current frame rather than the previous target.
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
